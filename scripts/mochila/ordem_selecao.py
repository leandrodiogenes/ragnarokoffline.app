"""Ordem dos personagens arrastando na seleção do login (#963, épico 55).

Na CharSelectV4 (grade de 15 vagas), arrastar um personagem para outra vaga manda o pacote nativo 0x8d4
(CH_REQ_CHANGE_CHARACTER_SLOT). O char-server (gancho do scripts/apply-grupo-char.py, grupo_contas::mover_vaga) não
troca `char_num` como o rAthena: grava a ordem nova em #MG_ORDEM$ da conta principal, a mesma das janelas Personagens e
Grupo (#816), responde 0x8d5/0xb70 e reenvia a lista já na ordem nova. O cursor volta para o personagem arrastado.
Arrastar é com o mouse (mousedown/mousemove/mouseup), não com o drag-and-drop do navegador: o clique da vaga
(genericCanvasDown) para a propagação, então a escuta fica na caixa da vaga, na captura.
Também põe a classe ui-widget na raiz da CharSelectV4: a lista de personagens ganha a barra de rolagem do tema.
Roda depois do renomear.py (usa as mesmas âncoras da CharSelectCommon).
"""
from selo import add_after, add_before

CHARSELECT = "src/UI/Components/CharSelect/CharSelectCommon.js"

PACKETS = """
// 0x8d4 -- mover vaga na seleção: vira a ordem dos personagens (#963)
PACKET.CH.REQ_CHANGE_CHARACTER_SLOT = function PACKET_CH_REQ_CHANGE_CHARACTER_SLOT() {
	this.slotBefore = 0;
	this.slotAfter = 0;
};
PACKET.CH.REQ_CHANGE_CHARACTER_SLOT.prototype.build = function () {
	const pkt_buf = new BinaryWriter(8);

	pkt_buf.writeShort(0x8d4);
	pkt_buf.writeUShort(this.slotBefore);
	pkt_buf.writeUShort(this.slotAfter);
	pkt_buf.writeUShort(0);
	return pkt_buf;
};

// 0x8d5 / 0xb70 -- resposta do mover vaga (#963): reason 0 = feito
PACKET.HC.ACK_CHANGE_CHARACTER_SLOT = function PACKET_HC_ACK_CHANGE_CHARACTER_SLOT(fp, end) {
	this.reason = fp.readUShort();
	this.moves = fp.readUShort();
};
PACKET.HC.ACK_CHANGE_CHARACTER_SLOT.size = -1;
"""

ENGINE_FUNCS = """/**
 * Ordem dos personagens (#963): arrastou da vaga `from` para a `to`; o servidor grava a ordem e reenvia a lista.
 *
 * @param {number} from
 * @param {number} to
 */
function onMoveRequest(from, to) {
	const pkt = new PACKET.CH.REQ_CHANGE_CHARACTER_SLOT();
	pkt.slotBefore = from;
	pkt.slotAfter = to;
	Network.sendPacket(pkt);
}

/**
 * Resposta do mover vaga (#963)
 *
 * @param {object} pkt - PACKET.HC.ACK_CHANGE_CHARACTER_SLOT
 */
function onMoveAnswer(pkt) {
	CharSelect.moveAnswer?.(pkt.reason);
}

"""

ORDEM_FUNCS = """	/* ------------------------------------------------------------------ *
	 * Ordem dos personagens arrastando (#963): solta noutra vaga e o servidor grava a ordem (#MG_ORDEM$ da conta principal,
	 * a mesma das janelas Personagens e Grupo) e reenvia a lista. Só a grade (V4). Nada muda de tamanho: a vaga
	 * arrastada fica apagada e a vaga de destino ganha contorno.
	 * ------------------------------------------------------------------ */

	const ORDEM_PX = 8; // o mouse precisa andar isto para virar arrasto (clique continua sendo clique)
	let _ordem = null; // { from, x, y, on }
	let _ordemGid = 0; // personagem arrastado: o cursor volta para ele quando a lista nova chegar

	function ordemVagaEm(x, y) {
		const boxes = Component.getRoot().querySelectorAll('.char_canvas');
		for (let i = 0; i < boxes.length; i++) {
			const r = boxes[i].getBoundingClientRect();
			if (x >= r.left && x < r.right && y >= r.top && y < r.bottom) {
				return i;
			}
		}
		return -1;
	}

	function ordemMarcar(from, to) {
		Component.getRoot().querySelectorAll('.char_canvas').forEach((box, i) => {
			box.classList.toggle('ordem-origem', i === from);
			box.classList.toggle('ordem-alvo', to >= 0 && i === to && i !== from);
		});
	}

	function ordemParar() {
		_ordem = null;
		window.removeEventListener('mousemove', ordemMover, true);
		window.removeEventListener('mouseup', ordemSoltar, true);
		ordemMarcar(-1, -1);
	}

	function ordemMover(event) {
		if (!_ordem) {
			return;
		}
		if (!_ordem.on) {
			if (Math.hypot(event.clientX - _ordem.x, event.clientY - _ordem.y) < ORDEM_PX) {
				return;
			}
			_ordem.on = true;
		}
		ordemMarcar(_ordem.from, ordemVagaEm(event.clientX, event.clientY));
	}

	function ordemSoltar(event) {
		const drag = _ordem;
		ordemParar();
		if (!drag || !drag.on) {
			return;
		}
		event.stopPropagation();
		const to = ordemVagaEm(event.clientX, event.clientY);
		const info = _slots[drag.from];
		if (to < 0 || to === drag.from || !info || _disable_UI !== false) {
			return;
		}
		_ordemGid = info.GID;
		Component.onMoveRequest(drag.from, to);
	}

	function bindOrdem(root) {
		root.querySelectorAll('.char_canvas').forEach((box, i) => {
			box.title = 'Clique: escolher · Clique duplo: entrar · Arraste: mudar a ordem';
			box.addEventListener(
				'mousedown',
				event => {
					if (event.button !== 0 || _disable_UI !== false || !_slots[i] || _slots[i].DeleteDate) {
						return;
					}
					ordemParar();
					_ordem = { from: i, x: event.clientX, y: event.clientY, on: false };
					window.addEventListener('mousemove', ordemMover, true);
					window.addEventListener('mouseup', ordemSoltar, true);
				},
				true
			);
		});
	}

	/**
	 * Resposta do servidor ao arrastar (#963). Deu certo: a lista nova chega logo depois.
	 *
	 * @param {number} reason - 0 = ordem salva
	 */
	Component.moveAnswer = function moveAnswer(reason) {
		if (reason !== 0) {
			_ordemGid = 0;
			UIManager.showMessageBox('Não foi possível mudar a ordem dos personagens. Tente de novo.', 'ok');
		}
	};

	Component.onMoveRequest = function onMoveRequest() {};

"""

CSS = """
/* Ordem dos personagens arrastando (#963): nada muda de tamanho, só a opacidade e o contorno */
#CharSelectV4 .char_canvas.ordem-origem canvas {
	opacity: 0.45;
}
#CharSelectV4 .char_canvas.ordem-alvo canvas {
	outline: 2px solid var(--ui-ac);
	outline-offset: -2px;
}
"""

EDITS = {
    "src/Network/PacketStructure.js": [
        ("PACKET.HC.ACK_CHANGE_CHARNAME.size = 4;\n", PACKETS, "PACKET.CH.REQ_CHANGE_CHARACTER_SLOT"),
    ],
    "src/Network/PacketRegister.js": [
        ("\t0x290: PACKET.HC.ACK_CHANGE_CHARNAME,\n",
         "\t0x8d5: PACKET.HC.ACK_CHANGE_CHARACTER_SLOT, // ordem dos personagens (#963)\n"
         "\t0xb70: PACKET.HC.ACK_CHANGE_CHARACTER_SLOT, // ordem dos personagens (#963), packetver >= 20201007\n",
         "PACKET.HC.ACK_CHANGE_CHARACTER_SLOT"),
    ],
    "src/Engine/CharEngine.js": [
        ("\t\tNetwork.hookPacket(PACKET.HC.CHARLIST_NOTIFY, onCharListNotify);\n",
         "\t\tNetwork.hookPacket(PACKET.HC.ACK_CHANGE_CHARACTER_SLOT, onMoveAnswer); // ordem dos personagens (#963)\n",
         "onMoveAnswer); // ordem dos personagens"),
        ("\tCharSelect.onCancelDeleteRequest = onCancelDeleteRequest;\n",
         "\tCharSelect.onMoveRequest = onMoveRequest; // ordem dos personagens (#963)\n", "CharSelect.onMoveRequest"),
    ],
    CHARSELECT: [
        ("\t\t\troot.querySelector('.rename')?.addEventListener('click', rename); // renomear (#197)\n",
         "\t\t\tbindOrdem(root); // ordem dos personagens arrastando (#963)\n", "bindOrdem(root);"),
        ("\t\t\t_list.push(character);\n\t\t\t_slots[character.CharNum] = character;\n",
         "\t\t\tif (_ordemGid && character.GID === _ordemGid) {\n"
         "\t\t\t\t// ordem dos personagens (#963): o cursor acompanha o personagem arrastado na lista nova\n"
         "\t\t\t\t_ordemGid = 0;\n"
         "\t\t\t\tconst slot = character.CharNum;\n"
         "\t\t\t\tsetTimeout(() => Component.__active && _slots[slot] === character && moveCursorTo(slot), 0);\n"
         "\t\t\t}\n",
         "_ordemGid && character.GID === _ordemGid"),
    ],
}


def apply(root, rb):
    for file, edits in EDITS.items():
        path = rb / file
        s = path.read_text(encoding="utf-8")
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        if file == "src/Engine/CharEngine.js":
            s = add_before(s, "/**\n * Player selection successful, get mapserver information to connect\n", ENGINE_FUNCS,
                           "function onMoveRequest(from, to)", path)
        if file == CHARSELECT:
            s = add_before(s, "\t/* ------------------------------------------------------------------ *\n"
                              "\t * Delete-reservation flow (V2 / V3 / V4)\n", ORDEM_FUNCS, "function bindOrdem(root)", path)
        path.write_bytes(s.encode("utf-8"))

    # Barra de rolagem do tema na lista de personagens: a regra do kit (UiKit.css) só troca a barra do jogo dentro de
    # .ui-win ou .ui-widget, e a seleção não tinha nenhuma das duas (UI-PADROES.md → "Antes de criar").
    html = rb / "src/UI/Components/CharSelect/CharSelectV4/CharSelectV4.html"
    s = html.read_text(encoding="utf-8")
    s = add_after(s, '<div id="CharSelectV4"', ' class="ui-widget"', '<div id="CharSelectV4" class="ui-widget"', html)
    html.write_bytes(s.encode("utf-8"))

    css = rb / "src/UI/Components/CharSelect/CharSelectV4/CharSelectV4.css"
    s = css.read_text(encoding="utf-8")
    if ".char_canvas.ordem-alvo" not in s:
        s = s.rstrip("\n") + "\n" + CSS
    css.write_bytes(s.encode("utf-8"))
    print("installed ordem dos personagens arrastando na seleção (#963)")
