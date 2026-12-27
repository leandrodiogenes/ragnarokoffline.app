"""Bake native Bounty Marker and Warehouse Manager NPCs into a server image.

    python scripts/bake-bounty-image.py <app root> <images.tar.gz in> <images.tar.gz out> [--mapas]

--mapas (#1053, "Instalar no jogo" do editor de mapas): só os mapas nativos, numa camada própria por cima. Não leva o que estiver
pela metade nos outros patches. O bake completo continua levando os mapas também.

The CI path (scripts/apply-server-mods.sh) puts these NPCs and the Bounty item
into the rAthena tree before the image is compiled. An installed
game already has a compiled image, and the NPC and tables are data files, so
there is no need to rebuild rAthena: this script reads the files the shipped
image really contains, runs the same apply-bounty-server.py over them, and adds
the result as one more layer on top of ragnarokmac/rathena.

Run again on a bundle it already baked and it replaces its own layer instead of
stacking a second one. The mariadb image is left untouched.
"""
from pathlib import Path
import gzip
import hashlib
import io
import json
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time

LAYER_TAG = 'bounty-marker native layer (scripts/bake-bounty-image.py)'
# Files apply-bounty-server.py reads or writes, relative to /rathena.
TOUCHED = ['db/re/item_db.yml', 'db/pre-re/item_db.yml', 'db/extension_db.yml', 'npc/scripts_custom.conf',
           'db/re/mob_db_world.yml',  # apply-mobfix-server.py (#386)
           # mapas nativos (apply-mapas-server.py) e eventos/tabelas nativas (apply-eventos-server.py), épico 39
           'db/re/map_cache.dat', 'db/map_index.txt', 'conf/maps_athena.conf', 'db/item_db.yml', 'db/mob_db.yml',
           # ARPG nativo (apply-arpg-server.py, #714): 6 opções de afixo com o efeito do mod
           'db/re/item_randomopt_db.yml',
           # Cozinha (apply-cozinha-server.py, #1250): temperos por mapa e poções
           'db/re/map_drops.yml', 'db/re/produce_db.txt']
OWNER = 1000  # the image's `rathena` user, which owns /rathena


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


MAPAS_TAG = 'native maps layer (scripts/bake-bounty-image.py --mapas)'
MAPAS_TOUCHED = ['db/re/map_cache.dat', 'db/map_index.txt', 'conf/maps_athena.conf']


def main():
    root, src, dst = map(Path, sys.argv[1:4])
    so_mapas = '--mapas' in sys.argv[4:]
    tag_camada, touched = (MAPAS_TAG, MAPAS_TOUCHED) if so_mapas else (LAYER_TAG, TOUCHED)
    era = src.stat()
    work = Path(tempfile.mkdtemp(prefix='bounty-bake-'))
    try:
        bundle = work / 'bundle'
        with tarfile.open(src, 'r:gz') as tar:
            tar.extractall(bundle, filter='data')
        blobs = bundle / 'blobs/sha256'
        manifest = json.loads((bundle / 'manifest.json').read_text())
        index = json.loads((bundle / 'index.json').read_text())
        image = next(m for m in manifest if any(t.startswith('ragnarokmac/rathena:') for t in m['RepoTags']))
        tag = next(t for t in image['RepoTags'] if t.startswith('ragnarokmac/rathena:'))
        old_config_digest = image['Config'].rsplit('/', 1)[1]
        config = json.loads((blobs / old_config_digest).read_text())
        entry = next(m for m in index['manifests'] if m['annotations'].get('io.containerd.image.name', '').endswith(tag))
        old_manifest_digest = entry['digest'].split(':', 1)[1]
        oci = json.loads((blobs / old_manifest_digest).read_text())

        # Drop every layer an earlier run of this script added.
        layers = list(image['Layers'])
        dropped = drop_own_layers(config, layers, oci, image, tag_camada)
        if dropped:
            print(f'replacing {dropped} {"map" if so_mapas else "bounty"} layer(s) of earlier bakes')

        # The merged view of the files we change: the topmost layer wins.
        tree = work / 'tree'
        wanted = {'rathena/' + p for p in touched}
        found = {}
        for layer in reversed(layers):
            with tarfile.open(bundle / layer) as tar:
                for member in tar.getmembers():
                    name = member.name.lstrip('./')
                    if name in wanted and name not in found and member.isfile():
                        out = tree / name
                        out.parent.mkdir(parents=True, exist_ok=True)
                        out.write_bytes(tar.extractfile(member).read())
                        found[name] = member.mode
            if len(found) == len(wanted):
                break
        missing = wanted - set(found)
        if missing:
            sys.exit(f'the image has no {", ".join(sorted(missing))}')
        before = {n: (tree / n).read_bytes() for n in found}

        python = sys.executable
        if so_mapas:
            subprocess.run([python, str(root / 'scripts/apply-mapas-server.py'), str(root), str(tree / 'rathena')], check=True)
            changed = sorted(n for n in found if (tree / n).read_bytes() != before[n])
            if not changed:
                if not dropped:
                    print('os mapas da imagem já são os do projeto: nada a trocar')
                    return
                changed = sorted(found)  # voltou ao que a camada de baixo já tem: regrava sem a camada antiga
        else:
            subprocess.run([python, str(root / 'scripts/apply-bounty-server.py'), str(root), str(tree / 'rathena')], check=True)
            subprocess.run([python, str(root / 'scripts/apply-warehouse-server.py'), str(root), str(tree / 'rathena')], check=True)
            # Caixa de Itens (#187): item nativo na tabela base (mesmos db/re e db/pre-re do Bounty).
            subprocess.run([python, str(root / 'scripts/apply-caixa-server.py'), str(root), str(tree / 'rathena')], check=True)
            subprocess.run([python, str(root / 'scripts/apply-expcard-server.py'), str(root), str(tree / 'rathena')], check=True)  # Cartões de EXP (épico 47)
            subprocess.run([python, str(root / 'scripts/apply-caixas-server.py'), str(root), str(tree / 'rathena')], check=True)  # Caixas (épico 50)
            subprocess.run([python, str(root / 'scripts/apply-arpg-server.py'), str(root), str(tree / 'rathena')], check=True)  # ARPG nativo (épico 50, #714)
            subprocess.run([python, str(root / 'scripts/apply-cozinha-server.py'), str(root), str(tree / 'rathena')], check=True)  # Cozinha (épico 81, #1250)
            subprocess.run([python, str(root / 'scripts/apply-ferreiro-server.py'), str(root), str(tree / 'rathena')], check=True)  # Ferreiro (épico 88)
            subprocess.run([python, str(root / 'scripts/apply-tecelao-server.py'), str(root), str(tree / 'rathena')], check=True)  # Tecelão (épico 91)
            subprocess.run([python, str(root / 'scripts/apply-bossnia-server.py'), str(root), str(tree / 'rathena')], check=True)
            subprocess.run([python, str(root / 'scripts/apply-treino-server.py'), str(root), str(tree / 'rathena')], check=True)  # Campo de Treino (épico 35)
            # Correções de dado nos monstros (#386: gramas do hero_dun1 viram plantas sem EXP).
            subprocess.run([python, str(root / 'scripts/apply-mobfix-server.py'), str(root), str(tree / 'rathena')], check=True)
            # Mapas nativos (patches/mapas/*) e eventos nativos com a biblioteca e as tabelas *_nativo (épico 39).
            subprocess.run([python, str(root / 'scripts/apply-mapas-server.py'), str(root), str(tree / 'rathena')], check=True)
            subprocess.run([python, str(root / 'scripts/apply-eventos-server.py'), str(root), str(tree / 'rathena')], check=True)

            changed = sorted(n for n in found if (tree / n).read_bytes() != before[n])
            changed.append('rathena/npc/custom/bounty_ui.txt')
            changed.append('rathena/npc/native_mods/storage-manager/warehouse_check.txt')
            changed.append('rathena/npc/native_mods/caixa/caixa.txt')  # Caixa de Itens (#189)
            changed.append('rathena/npc/native_mods/bossnia/bossnia.txt')
            changed.append('rathena/npc/native_mods/treino/treino.txt')
            changed.append('rathena/npc/native_mods/expcard/expcard.txt')  # Cartões de EXP (épico 47)
        # Tudo o que os scripts criaram e não estava na lista acima (eventos nativos, tabelas *_nativo).
        for path in sorted((tree / 'rathena').rglob('*')):
            name = path.relative_to(tree).as_posix()
            if path.is_file() and name not in found and name not in changed:
                changed.append(name)
        print('layer files:', *changed, sep='\n  ')

        # One deterministic layer: the directory, then the files.
        mtime = int(time.time())
        raw = io.BytesIO()
        with tarfile.open(fileobj=raw, mode='w', format=tarfile.PAX_FORMAT) as tar:
            dirs = {'rathena/', 'rathena/npc/', 'rathena/npc/custom/', 'rathena/npc/native_mods/', 'rathena/npc/native_mods/storage-manager/', 'rathena/npc/native_mods/bossnia/', 'rathena/npc/native_mods/treino/'}
            for name in changed:  # as pastas de cada arquivo novo, na ordem do tar
                parts = name.split('/')[:-1]
                dirs |= {'/'.join(parts[:i]) + '/' for i in range(1, len(parts) + 1)}
            for d in sorted(dirs, key=lambda d: (d.count('/'), d)):
                info = tarfile.TarInfo(d)
                info.type, info.mode, info.mtime = tarfile.DIRTYPE, 0o755, mtime
                info.uid = info.gid = OWNER
                info.uname = info.gname = 'rathena'
                tar.addfile(info)
            for name in changed:
                data = (tree / name).read_bytes()
                info = tarfile.TarInfo(name)
                info.size, info.mode, info.mtime = len(data), 0o644, mtime
                info.uid = info.gid = OWNER
                info.uname = info.gname = 'rathena'
                tar.addfile(info, io.BytesIO(data))
        layer = raw.getvalue()
        layer_digest = sha(layer)
        (blobs / layer_digest).write_bytes(layer)

        config['rootfs']['diff_ids'].append('sha256:' + layer_digest)
        config['history'].append({'created': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(mtime)),
                                  'created_by': tag_camada, 'comment': 'native maps' if so_mapas else 'npc/custom/bounty_ui.txt + Bounty_Marker item'})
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

        # Blobs nothing references any more (the replaced config/manifest/layer).
        used = {Path(p).name for m in manifest for p in [m['Config'], *m['Layers']]}
        used |= {m['digest'].split(':', 1)[1] for m in index['manifests']}
        for m in index['manifests']:
            used |= {l['digest'].split(':', 1)[1] for l in json.loads((blobs / m['digest'].split(':', 1)[1]).read_text())['layers']}
            used.add(json.loads((blobs / m['digest'].split(':', 1)[1]).read_text())['config']['digest'].split(':', 1)[1])
        for blob in blobs.iterdir():
            if blob.name not in used:
                blob.unlink()

        tmp = dst.with_name(dst.name + '.part')
        with open(tmp, 'wb') as fh, gzip.GzipFile(fileobj=fh, mode='wb', compresslevel=6, mtime=0) as gz:
            with tarfile.open(fileobj=gz, mode='w', format=tarfile.PAX_FORMAT) as tar:
                for name in ['blobs', 'blobs/sha256', *sorted('blobs/sha256/' + b.name for b in blobs.iterdir()),
                             'index.json', 'manifest.json', 'oci-layout', 'repositories']:
                    tar.add(bundle / name, arcname=name, recursive=False)
        agora = src.stat()
        if (agora.st_mtime_ns, agora.st_size) != (era.st_mtime_ns, era.st_size):
            tmp.unlink()
            sys.exit('a imagem do servidor mudou durante a instalação (outra instalação em andamento?): tente de novo')
        tmp.replace(dst)
        print(f'{tag}: config sha256:{config_digest}')
        print(f'{tag}: manifest sha256:{oci_digest}')
        print(f'wrote {dst}')
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == '__main__':
    main()
