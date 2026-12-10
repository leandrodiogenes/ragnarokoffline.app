"""Troca o map-server da imagem do servidor por um compilado com o Auto Caca.

    python scripts/bake-autocaca-image.py <images.tar.gz entrada> <images.tar.gz saida> <map-server> [<char-server>]

Com <char-server>, a mesma camada leva tambem /rathena/char-server (precisa quando
uma constante compartilhada muda, ex.: MAX_INVENTORY — o char carrega/salva a mochila).

O app instalado ja tem uma imagem ragnarokmac/rathena compilada (mais a camada do
Bounty, se houver). Este script NAO recompila nada: so acrescenta UMA camada com o
binario /rathena/map-server novo por cima. Rodar de novo num bundle que ele ja
assou substitui a propria camada em vez de empilhar outra. A imagem do mariadb nao
e tocada. Molde: scripts/bake-bounty-image.py. Rollback: ro-source/BOT-PROJECT.md.
"""
from pathlib import Path
import gzip
import hashlib
import io
import json
import shutil
import sys
import tarfile
import tempfile
import time

LAYER_TAG = 'autocaca map-server layer (scripts/bake-autocaca-image.py)'
OWNER = 1000  # usuario `rathena` da imagem, dono de /rathena


def drop_own_layers(config, layers, oci, image, tag):
    """Tira TODAS as camadas deste script, em qualquer posição: com dois scripts se alternando,
    a camada antiga nem sempre é a última e ficava empilhada (só a de cima vale). Devolve quantas."""
    hist, keep_layers, keep_diff, keep_oci = [], [], [], []
    diff, oci_layers, i, dropped = config['rootfs']['diff_ids'], oci['layers'], 0, 0
    for h in config['history']:
        if h.get('empty_layer'):
            hist.append(h)
            continue
        if i >= len(layers):
            raise SystemExit('histórico da imagem não bate com as camadas')
        if h.get('created_by') == tag:
            image.get('LayerSources', {}).pop('sha256:' + layers[i].rsplit('/', 1)[1], None)
            dropped += 1
        else:
            hist.append(h)
            keep_layers.append(layers[i])
            keep_diff.append(diff[i])
            keep_oci.append(oci_layers[i])
        i += 1
    if i != len(layers) or len(diff) != len(layers) or len(oci_layers) != len(layers):
        raise SystemExit('histórico da imagem não bate com as camadas')
    config['history'], config['rootfs']['diff_ids'], oci['layers'] = hist, keep_diff, keep_oci
    layers[:] = keep_layers
    return dropped


def sha(data):
    return hashlib.sha256(data).hexdigest()


def main():
    src, dst, binary = map(Path, sys.argv[1:4])
    char_exe = None
    if len(sys.argv) > 4:
        char_exe = Path(sys.argv[4]).read_bytes()
        if char_exe[:4] != b'ELF' or b'char_athena.conf' not in char_exe:
            sys.exit(f'{sys.argv[4]} nao e um char-server')
    exe = binary.read_bytes()
    if exe[:4] != b'\x7fELF':
        sys.exit(f'{binary} nao e um executavel ELF')
    if b'npc/re/scripts_main.conf' not in exe or b'npc/pre-re/scripts_main.conf' in exe:
        sys.exit(f'{binary} nao e um map-server renewal')
    if b'[Auto Caca]' not in exe:
        sys.exit(f'{binary} nao tem o modulo Auto Caca')

    work = Path(tempfile.mkdtemp(prefix='autocaca-bake-'))
    try:
        bundle = work / 'bundle'
        with tarfile.open(src, 'r:gz') as tar:
            tar.extractall(bundle, filter='data')
        blobs = bundle / 'blobs/sha256'
        manifest = json.loads((bundle / 'manifest.json').read_text())
        index = json.loads((bundle / 'index.json').read_text())
        image = next(m for m in manifest if any(t.startswith('ragnarokmac/rathena:') for t in m['RepoTags']))
        tag = next(t for t in image['RepoTags'] if t.startswith('ragnarokmac/rathena:'))
        config = json.loads((blobs / image['Config'].rsplit('/', 1)[1]).read_text())
        entry = next(m for m in index['manifests'] if m['annotations'].get('io.containerd.image.name', '').endswith(tag))
        oci = json.loads((blobs / entry['digest'].split(':', 1)[1]).read_text())

        layers = list(image['Layers'])
        dropped = drop_own_layers(config, layers, oci, image, LAYER_TAG)
        if dropped:
            print(f'substituindo {dropped} camada(s) Auto Caca de bakes anteriores')

        mtime = int(time.time())
        raw = io.BytesIO()
        with tarfile.open(fileobj=raw, mode='w', format=tarfile.PAX_FORMAT) as tar:
            info = tarfile.TarInfo('rathena/')
            info.type, info.mode, info.mtime = tarfile.DIRTYPE, 0o755, mtime
            info.uid = info.gid = OWNER
            info.uname = info.gname = 'rathena'
            tar.addfile(info)
            info = tarfile.TarInfo('rathena/map-server')
            info.size, info.mode, info.mtime = len(exe), 0o755, mtime
            info.uid = info.gid = OWNER
            info.uname = info.gname = 'rathena'
            tar.addfile(info, io.BytesIO(exe))
            if char_exe is not None:
                info = tarfile.TarInfo('rathena/char-server')
                info.size, info.mode, info.mtime = len(char_exe), 0o755, mtime
                info.uid = info.gid = OWNER
                info.uname = info.gname = 'rathena'
                tar.addfile(info, io.BytesIO(char_exe))
        layer = raw.getvalue()
        layer_digest = sha(layer)
        (blobs / layer_digest).write_bytes(layer)

        config['rootfs']['diff_ids'].append('sha256:' + layer_digest)
        config['history'].append({'created': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(mtime)),
                                  'created_by': LAYER_TAG, 'comment': 'map-server sha256:' + sha(exe)
                                  + (' char-server sha256:' + sha(char_exe) if char_exe is not None else '')})
        config['created'] = config['history'][-1]['created']
        config_bytes = json.dumps(config, separators=(',', ':')).encode()
        config_digest = sha(config_bytes)
        (blobs / config_digest).write_bytes(config_bytes)

        oci['config'] = {**oci['config'], 'digest': 'sha256:' + config_digest, 'size': len(config_bytes)}
        oci['layers'].append({'mediaType': 'application/vnd.oci.image.layer.v1.tar',
                              'digest': 'sha256:' + layer_digest, 'size': len(layer)})
        oci_bytes = json.dumps(oci, separators=(',', ':')).encode()
        oci_digest = sha(oci_bytes)
        (blobs / oci_digest).write_bytes(oci_bytes)

        entry['digest'], entry['size'] = 'sha256:' + oci_digest, len(oci_bytes)
        image['Config'] = 'blobs/sha256/' + config_digest
        image['Layers'] = layers + ['blobs/sha256/' + layer_digest]
        image.setdefault('LayerSources', {})['sha256:' + layer_digest] = {
            'mediaType': 'application/vnd.oci.image.layer.v1.tar', 'size': len(layer), 'digest': 'sha256:' + layer_digest}
        (bundle / 'manifest.json').write_text(json.dumps(manifest, separators=(',', ':')))
        (bundle / 'index.json').write_text(json.dumps(index, separators=(',', ':')))
        repos = json.loads((bundle / 'repositories').read_text())
        repo, version = tag.split(':')
        repos[repo][version] = layer_digest
        (bundle / 'repositories').write_text(json.dumps(repos, separators=(',', ':')))

        used = {Path(p).name for m in manifest for p in [m['Config'], *m['Layers']]}
        used |= {m['digest'].split(':', 1)[1] for m in index['manifests']}
        for m in index['manifests']:
            doc = json.loads((blobs / m['digest'].split(':', 1)[1]).read_text())
            used |= {l['digest'].split(':', 1)[1] for l in doc['layers']}
            used.add(doc['config']['digest'].split(':', 1)[1])
        for blob in blobs.iterdir():
            if blob.name not in used:
                blob.unlink()

        tmp = dst.with_name(dst.name + '.part')
        with open(tmp, 'wb') as fh, gzip.GzipFile(fileobj=fh, mode='wb', compresslevel=6, mtime=0) as gz:
            with tarfile.open(fileobj=gz, mode='w', format=tarfile.PAX_FORMAT) as tar:
                for name in ['blobs', 'blobs/sha256', *sorted('blobs/sha256/' + b.name for b in blobs.iterdir()),
                             'index.json', 'manifest.json', 'oci-layout', 'repositories']:
                    tar.add(bundle / name, arcname=name, recursive=False)
        tmp.replace(dst)
        print(f'{tag}: config sha256:{config_digest}')
        print(f'{tag}: manifest sha256:{oci_digest}')
        print(f'map-server sha256:{sha(exe)}')
        print(f'gravado {dst}')
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == '__main__':
    main()
