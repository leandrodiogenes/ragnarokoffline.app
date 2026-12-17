"""Chão do mapa sem pedaços pretos (#818).

O roBrowser monta todas as texturas do chão num atlas só (`Renderer/Map/Ground.js`, `initTextures`). Textura que falha no
carregamento do mapa (`Texture.load` com sucesso falso) deixa a vaga dela vazia no atlas, e todo chão que usa aquela textura
fica preto até o mapa carregar de novo. Medido no arpg_hub em 2026-12-17: 2 das 19 vagas vazias no atlas da placa de vídeo,
com as 19 texturas inteiras no cache do client e no servidor de assets.

- Cada montagem tem uma geração: um carregamento velho (mapa trocado no meio) não desenha mais no atlas do mapa novo.
- O atlas tem um canvas próprio, fora do `procCanvas` (que a cor dos tiles também usa).
- Textura que falhou é buscada de novo direto no servidor de assets (fora do cache de arquivos e do worker do mapa), até
  3 vezes, desenhada na vaga dela e o atlas sobe de novo para a placa.
- Diagnóstico: `globalThis.__chaoDiag` guarda as últimas falhas (nome, motivo, se recuperou), e o console avisa.

Idempotente. Correção candidata ao fork do roBrowser (docs/FORKS.md) depois de confirmada."""
from pathlib import Path

MARCA = '__chaoDiag'

NOVO = r'''/**
 * #818: a montagem do atlas tem geração e canvas próprios, e textura que falha é buscada de novo no servidor de assets.
 */
let _atlasGen = 0;
const atlasCanvas = document.createElement('canvas');
const atlasCtx = atlasCanvas.getContext('2d', { willReadFrequently: true });

function chaoNota(evento) {
	const d = (globalThis.__chaoDiag ||= { falhas: [] });
	d.falhas.push({ quando: new Date().toISOString(), ...evento });
	if (d.falhas.length > 40) d.falhas.splice(0, d.falhas.length - 40);
}

function initTextures(gl, textures, names) {
	// Find texture size
	const count = textures.length;
	const textureCols = Math.round(Math.sqrt(count));
	const atlasWidth = WebGL.toPowerOfTwo(textureCols * 258);
	const atlasHeight = WebGL.toPowerOfTwo(Math.ceil(Math.sqrt(count)) * 258);
	const gen = ++_atlasGen;

	if (atlasCanvas.width !== atlasWidth || atlasCanvas.height !== atlasHeight) {
		atlasCanvas.width = atlasWidth;
		atlasCanvas.height = atlasHeight;
	}

	atlasCtx.clearRect(0, 0, atlasWidth, atlasHeight);
	let loaded = 0;
	const falhas = [];

	function desenha(img, index) {
		const x = (index % textureCols) * 258;
		const y = Math.floor(index / textureCols) * 258;
		atlasCtx.clearRect(x, y, 258, 258);
		atlasCtx.drawImage(img, x + 0, y + 0, 258, 258); // generate border
		atlasCtx.drawImage(img, x + 1, y + 1, 256, 256);
	}

	function nome(index) {
		return names && names[index] ? String(names[index]) : '';
	}

	// Busca de novo, direto no servidor de assets (o mesmo caminho do FileManager.getHTTP), fora do cache e do worker.
	function recupera(index, tentativa) {
		const arquivo = nome(index);
		if (!arquivo) {
			chaoNota({ indice: index, nome: '', motivo: 'sem nome para buscar de novo', recuperou: false });
			return;
		}
		const caminho = ('data/texture/' + arquivo).replace(/\\/g, '/');
		const url = location.origin + '/' + caminho.replace(/[^/]+/g, a => encodeURIComponent(a));
		const falhou = erro => {
			if (gen !== _atlasGen) return; // outro mapa já está montando
			if (tentativa < 3) {
				setTimeout(() => recupera(index, tentativa + 1), 500 * tentativa);
				return;
			}
			chaoNota({ indice: index, nome: arquivo, motivo: String(erro), recuperou: false });
			console.warn(`[Chão] não consegui carregar a textura ${arquivo}: ${erro}`);
		};
		fetch(url)
			.then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('HTTP ' + r.status))))
			.then(buffer => {
				const ext = (arquivo.match(/\.([^.]+)$/) || [null, 'bmp'])[1].toLowerCase();
				const dado = ext === 'tga' ? buffer : URL.createObjectURL(new Blob([buffer], { type: 'image/' + ext }));
				Texture.load(dado, function (ok) {
					if (gen !== _atlasGen) return;
					if (!ok) {
						falhou('imagem não abriu');
						return;
					}
					desenha(this, index);
					onTextureAtlasComplete(gl, atlasCanvas);
					chaoNota({ indice: index, nome: arquivo, motivo: 'recuperada', tentativa, recuperou: true });
					console.info(`[Chão] textura recuperada: ${arquivo}`);
				});
			})
			.catch(erro => falhou(erro?.message || erro));
	}

	function onTextureCompleteBuildAtlas(success, index) {
		if (gen !== _atlasGen) {
			return; // carregamento velho: não mexe no atlas do mapa novo
		}

		if (success) {
			desenha(this, index);
		} else {
			falhas.push(index);
			const motivo = textures[index] ? 'imagem não abriu' : 'arquivo não chegou do carregamento do mapa';
			chaoNota({ indice: index, nome: nome(index), motivo, recuperou: null });
			console.warn(`[Chão] textura ${nome(index) || index} falhou (${motivo}); buscando de novo`);
		}

		if (++loaded === count) {
			onTextureAtlasComplete(gl, atlasCanvas);
			falhas.forEach(index => recupera(index, 1));
		}
	}

	// Fetch all images, and draw them in a mega-texture
	for (let i = 0; i < count; ++i) {
		Texture.load(textures[i], onTextureCompleteBuildAtlas, i);
	}
}
'''


def apply(root: Path, rb: Path):
    path = rb / 'src/Renderer/Map/Ground.js'
    s = path.read_text(encoding='utf-8')
    if MARCA in s:
        print('chao: atlas do chão com recuperação já instalado')
        return
    nl = '\r\n' if '\r\n' in s else '\n'
    ini = s.find('function initTextures(gl, textures) {')
    fim = s.find(nl + '/**' + nl + ' * Send the texture atlas to GPU', ini)
    if ini < 0 or fim < 0 or s.count('function initTextures(gl, textures) {') != 1:
        raise SystemExit(f'chao: initTextures não encontrado em {path}')
    s = s[:ini] + NOVO.replace('\n', nl).rstrip() + nl + s[fim:]
    chamada = '\tinitTextures(gl, data.textures);'
    if s.count(chamada) != 1:
        raise SystemExit(f'chao: chamada do initTextures não encontrada em {path}')
    s = s.replace(chamada, '\tinitTextures(gl, data.textures, data.textureNames); // #818: nomes para buscar de novo o que falhar')
    path.write_bytes(s.encode('utf-8'))
    print('chao: atlas do chão com geração própria e recuperação de textura (#818) installed')
