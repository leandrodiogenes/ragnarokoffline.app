"""Gera o controle de respawn dos MVPs do mod cacadas.

Uso:
    python tools/gen_mvp.py [images.tar.gz] [mob-index.tsv]

O servidor nasce todos os MVPs ao ligar e esquece quem morreu. Para simular um
servidor sempre ligado, o mod vira o dono desses spawns:

  1. lê os scripts de spawn REAIS da imagem do servidor (runtime/dist/images.tar.gz,
     a camada de cima vence) que a era renewal carrega (lista "load" do mob-index);
  2. para cada script com spawn fixo de MVP, grava uma cópia em
     npc/mvpstock/<caminho> com as linhas do MVP comentadas, e põe o original em
     stock-npc-remove.txt (o app gera `delnpc:` para ele);
  3. grava npc/cacadas_mvp_table.txt: function F_CCM_Table com mapa, área e
     tempo de respawn (delay1 + até delay2, em segundos) de cada MVP.

O NPC cacadas_mvp (npc/cacadas_mvp.txt) faz o resto. Rode de novo quando o
rAthena/mods mudarem os spawns (o resultado é determinístico).
"""
from collections import defaultdict
import os
from pathlib import Path
import json
import re
import sys
import tarfile

HERE = Path(__file__).resolve().parent.parent
DEFAULT_IMAGES = Path(os.environ.get("RAGNAROK_RAIZ", "J:/Games/Ragnarok"), "dados/runtime/dist/images.tar.gz")
DEFAULT_INDEX = Path(os.environ.get("RAGNAROK_RAIZ", "J:/Games/Ragnarok"), "app/resources/payload/mods/navigation-server-monsters/mob-index.tsv")
ERA = "renewal"
STOCK_DIR = HERE / "npc" / "mvpstock"
TABLE = HERE / "npc" / "cacadas_mvp_table.txt"
REMOVE = HERE / "stock-npc-remove.txt"
LINE = re.compile(r"^([^/\t][^\t]*)\t(boss_monster|monster)\t([^\t]*)\t([^\t]*)$")
CHUNK = 30

# MVPs que o servidor cria por script em mapa aberto (#144). Um só vivo por grupo; o script continua dono do
# lugar e dos ajudantes, e o relógio das Caçadas diz quando e qual. (npc, mapa, ids, delay1 s, delay2 s, por abates)
GROUPS = [
    ("mvp_niflheim", "niflheim", [1373], 7980, 0, 0),
    ("mvp_lhz_dun03", "lhz_dun03", range(1646, 1652), 6000, 1800, 0),
    ("mvp_lhz_dun04", "lhz_dun04", range(2235, 2242), 6000, 1800, 0),
    ("lhz_dun_n", "lhz_dun_n", [*range(3220, 3226), *range(3240, 3247)], 6000, 0, 1),
]
LHZ_TIMER = ("OnTimer6000000: // delay1 = 6000000 ms (100 min)\n\tstopnpctimer;\n"
             "\tsleep rand(0,30)*60000; // 0 to 30 minutes\nOnInit:\n")
ASK = "\tend;\nOnCcmSpawn:  // [cacadas] chamado por F_CCM_Spawn\n"
NEW = " $@ccm_new = $@mobid[0];"
# MVPs por abates (#1589): a contagem, a espera e o chefe são do map-server (midgard/abates.hpp). Do script do rAthena fica só o
# evento dos monstros, com o HOOK. arquivo -> [scripts]
ABATES = {
    "npc/re/mobs/dungeons/lhz_dun_n.txt": ["lhz_dun_n"],
    "npc/re/mobs/dungeons/tur_dun.txt": ["illusion_turtle_boss"],
    "npc/re/mobs/dungeons/anthell.txt": ["ant_d02_i_boss"],
    "npc/re/mobs/dungeons/iz_dun.txt": ["iz_d04_i_boss", "iz_d05_i_boss"],
    "npc/re/mobs/dungeons/ein_dun.txt": ["ein_d02_i_boss"],
    "npc/re/mobs/dungeons/pay_dun.txt": ["illusion_mob#moonlight"],
    "npc/re/mobs/dungeons/prt_maze.txt": ["prt_mz03_i_boss"],
    "npc/re/mobs/dungeons/beach_dun.txt": ["illusion_luanda"],
}
ABATES_NOTA = "// [cacadas] contagem, espera e chefe: map-server (midgard/abates.hpp, #1589); avisos no NPC `abates` (cacadas_mvp.txt)"
# Luanda: os monstros também são do script (dois grupos, um por vez). O map-server diz de quem é a vez e chama OnVirou.
LUANDA = """	end;
OnMob20270: callsub( S_Mob, 20270, 5 );	// ILL_TRI_JOINT
OnMob20271: callsub( S_Mob, 20271, 5 );	// ILL_STALACTIC_GOLEM
OnMob20272: callsub( S_Mob, 20272, 5 );	// ILL_MEGALITH
OnMob20274: callsub( S_Mob, 20274, 4 );	// ILL_STONE_SHOOTER
OnMob20275: callsub( S_Mob, 20275, 4 );	// ILL_WOOTAN_SHOOTER
OnMob20276: callsub( S_Mob, 20276, 4 );	// ILL_WOOTAN_FIGHTER
S_Mob:
	.@group = getarg(1);
	if (.@group != .group)
		end;
	.@mob_id = getarg(0);
	sleep 5000;
	if (.@group == .group)
		monster "com_d02_i",0,0,"--ja--",.@mob_id,1,"illusion_luanda::OnMob" + .@mob_id;
	end;

OnVirou:
	if (.swap == 0) {	// ILL_TAO_GUNKA
		mapannounce "com_d02_i", "Ancient Tao Gunka: Megaliths, it's time to crouch and hold your breath.", bc_map, 0x70DBDB;
		sleep 2000;
		mapannounce "com_d02_i", "Ancient Tao Gunka: We'll grow stronger as we unhook and step out into the world.", bc_map, 0x70DBDB;
		sleep 2000;
		mapannounce "com_d02_i", "Ancient Tao Gunka: Crouch. When you crouch, you megalith.", bc_map, 0x70DBDB;
	}
	else {	// ILL_WOOTAN_DEFENDER
		mapannounce "com_d02_i", "Ancient Wootan Defender: Ugh.. Quite a dangerous wound..", bc_map, 0x70DBDB;
		sleep 2000;
		mapannounce "com_d02_i", "Ancient Wootan Defender: You pushed me, a warrior of the Wootan tribe, this far. It's pretty good. It's a pity, but I'm going to step down now.", bc_map, 0x70DBDB;
		sleep 2000;
		mapannounce "com_d02_i", "Ancient Wootan Defender: Listen to all Wootans! Leave now and commit to the next one.", bc_map, 0x70DBDB;
	}
	sleep 1000;
	.group = 0;	// quem ia renascer do grupo antigo não renasce mais
	for ( .@i = 0; .@i < 3; ++.@i ) {
		.@mob_id = 20270 + .@i + .swap;
		killmonster "com_d02_i", "illusion_luanda::OnMob" + .@mob_id;
	}
	callsub( S_SpawnInit );
	end;

S_SpawnInit:
	.swap = 4 * abates_api("vez", "com_d02_i");	// 0 = Tao Gunka, 4 = Wootan Defender (soma no ID do monstro)
	.group = 5 - .swap / 4;	// UMOB_GROUP_ID
	for ( .@i = 0; .@i < 3; ++.@i ) {
		.@mob_id = 20270 + .@i + .swap;
		monster "com_d02_i",0,0,"--ja--",.@mob_id,50,"illusion_luanda::OnMob" + .@mob_id;
	}
	return;

OnInit:
	callsub( S_SpawnInit );
	end;
"""
# arquivo -> [(trecho original, trecho novo, quantas vezes)]
SCRIPT_PATCHES = {
    "npc/re/mobs/fields/niflheim.txt": [
        ("OnTimer7980000: // delay1 = 7980000 ms (133 min)\n\tstopnpctimer;\nOnInit:\n", ASK, 1),
        ('"Lord Of Death",1373,1,strnpcinfo(3)+"::OnLoDDead";', '"Lord Of Death",1373,1,strnpcinfo(3)+"::OnLoDDead";' + NEW, 7),
        ("OnLoDDead:\n", 'OnLoDDead:\n\tcallfunc "F_CCM_Died";\n', 1),
        ("\tinitnpctimer;\nOnInvasionMonsters:", "OnInvasionMonsters:", 1),
    ],
    "npc/re/mobs/dungeons/lhz_dun.txt": [
        (LHZ_TIMER, ASK, 2),
        ("set .@mob,rand(1646,1651);", "set .@mob,$@ccm_want;", 1),
        ("set .@mob,rand(2235,2241);", "set .@mob,$@ccm_want;", 1),
        ('.@mob,1,strnpcinfo(3)+"::OnMyMVPDead";', '.@mob,1,strnpcinfo(3)+"::OnMyMVPDead";' + NEW, 1),
        ('.@mob,1,strnpcinfo(3)+"::OnLhzMvPDead";', '.@mob,1,strnpcinfo(3)+"::OnLhzMvPDead";' + NEW, 1),
        ("OnMyMVPDead:\n", 'OnMyMVPDead:\n\tcallfunc "F_CCM_Died";\n', 1),
        ("OnLhzMvPDead:\n", 'OnLhzMvPDead:\n\tcallfunc "F_CCM_Died";\n', 1),
        ("\tinitnpctimer;\nOnMy99Dead:", "OnMy99Dead:", 2),
    ],
}


def image_npc_files(images, wanted):
    """{caminho relativo a /rathena: bytes} dos arquivos pedidos (camada de cima vence)."""
    found = {}
    with tarfile.open(images, "r:gz") as outer:
        manifest = json.load(outer.extractfile("manifest.json"))
        image = next(m for m in manifest if any(t.startswith("ragnarokmac/rathena:") for t in m["RepoTags"]))
        for layer in reversed(image["Layers"]):
            with tarfile.open(fileobj=outer.extractfile(layer), mode="r|") as tar:
                for m in tar:
                    name = m.name.lstrip("./")
                    if not name.startswith("rathena/"):
                        continue
                    rel = name[len("rathena/"):]
                    if rel in wanted and rel not in found and m.isfile():
                        found[rel] = tar.extractfile(m).read()
            if len(found) == len(wanted):
                break
    return found


HOOK = '\tif (playerattached()) doevent "cacadas_ctrl::OnNPCKillEvent";  // [cacadas] conta o abate nas Caçadas'


def kill_labels(lines):
    """{(npc, label)} dos spawns fixos (não-MVP também) que levam evento de script."""
    out = set()
    for line in lines:
        m = LINE.match(line.rstrip("\r"))
        if not m:
            continue
        p = [x.strip() for x in m.group(4).split(",")]
        ev = p[4].strip('"') if len(p) > 4 else ""
        if "::" in ev:
            npc, label = ev.split("::", 1)
            out.add((npc, label))
    return out


def inject_kill_hook(lines, npc, label):
    """Põe HOOK logo após `label:` dentro do NPC `npc` (nome único). True se pôs."""
    head = re.compile(r"^[^/\t][^\t]*\t(?:script|duplicate\([^)]*\))\t([^\t]*)\t")
    lab = re.compile(r"^(\s*" + re.escape(label) + r"\s*:)\s*(.*)$")
    inside = False
    for i, line in enumerate(lines):
        h = head.match(line)
        if h:
            name = h.group(1)
            inside = (name.split("::")[-1] if "::" in name else name) == npc
            continue
        lm = lab.match(line.rstrip("\r")) if inside else None
        if lm:
            if i + 1 < len(lines) and "[cacadas] conta o abate" in lines[i + 1]:
                return False
            rest = lm.group(2)
            if rest and not rest.startswith("//"):  # "OnX: callsub(...);" na mesma linha
                lines[i:i + 1] = [lm.group(1), HOOK, "\t" + rest]
            else:
                lines.insert(i + 1, HOOK)
            return True
    print(f"  aviso: não achei {npc}::{label}")
    return False


def strip_counter(lines, npc, labels):
    """Troca o corpo do script `npc` (até o "}" da coluna 0): sobram os labels dos monstros com o HOOK, ou o texto da Luanda."""
    head = re.compile(r"^[^/\t][^\t]*\tscript\t" + re.escape(npc) + r"\t[^\t]*\{\s*$")
    at = [i for i, line in enumerate(lines) if head.match(line.rstrip("\r"))]
    if len(at) != 1:
        sys.exit(f"{npc}: achei {len(at)} scripts com esse nome")
    end = next(i for i in range(at[0] + 1, len(lines)) if lines[i].rstrip("\r") == "}")
    if npc == "illusion_luanda":
        body = LUANDA.rstrip("\n").split("\n")
    else:
        if not labels:
            sys.exit(f"{npc}: nenhum monstro com evento deste script")
        body = ["\tend;"]
        for label in labels:
            body += [f"{label}:", HOOK, "\tend;"]
    lines[at[0] + 1:end] = [ABATES_NOTA] + body


def main():
    images = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_IMAGES
    index = Path(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_INDEX
    loaded, mvp, aegis = [], {}, {}
    for raw in index.read_text(encoding="utf-8").splitlines():
        if not raw or raw.startswith("#"):
            continue
        f = raw.split("\t")
        if f[0] == "load" and f[1] == ERA:
            loaded.append(f[2])
        elif f[0] == "mob" and f[1] == ERA:
            mvp[int(f[2])] = f[9] == "1"
            aegis[f[3]] = int(f[2])
    mob_files = [p for p in loaded if p.startswith("npc/") and "/mobs/" in p or "/custom/lasagna/" in p]
    files = image_npc_files(images, set(mob_files))
    print(f"{len(files)} scripts de spawn lidos da imagem")

    spawns = []            # (map, x, y, xs, ys, mob, d1s, d2s, src)
    changed = {}           # rel -> texto novo
    for rel in mob_files:
        data = files.get(rel)
        if data is None:
            continue
        text = data.decode("utf-8", errors="surrogateescape")
        lines = text.split("\n")
        touched = False
        for i, line in enumerate(lines):
            m = LINE.match(line.rstrip("\r"))
            if not m:
                continue
            where, _kind, name, w4 = m.groups()
            if "," in name:  # nível trocado (variação de evento): fica com o servidor
                continue
            p = [x.strip() for x in w4.split(",")]
            who = p[0]
            mid = int(who) if who.isdigit() else aegis.get(who)
            if not mid or not mvp.get(mid):
                continue
            amount = int(p[1]) if len(p) > 1 and p[1].isdigit() else 1
            d1 = int(p[2]) if len(p) > 2 and p[2].isdigit() else 0
            d2 = int(p[3]) if len(p) > 3 and p[3].isdigit() else 0
            event = p[4] if len(p) > 4 else ""
            if event and not event.isdigit():  # spawn com evento de script: não mexe
                continue
            c = where.split(",")
            mp = c[0]
            nums = [int(x) if x.strip().lstrip("-").isdigit() else 0 for x in c[1:5]] + [0, 0, 0, 0]
            for _ in range(max(1, amount)):
                spawns.append((mp, nums[0], nums[1], nums[2], nums[3], mid, d1 // 1000, d2 // 1000, rel))
            lines[i] = "// [cacadas] MVP com respawn controlado pelo mod (npc/cacadas_mvp.txt): " + line
            touched = True
        # Spawns fixos com evento de script ("NPC::OnLabel"): o rAthena roda só o
        # evento do spawn e NÃO dispara OnNPCKillEvent (mob.cpp), então as Caçadas
        # não contariam esses abates (ex.: mapas "_i" de Ilusão). Repassa o abate.
        for npc, label in sorted(kill_labels(lines)):
            if inject_kill_hook(lines, npc, label):
                touched = True
        for npc in ABATES.get(rel, []):
            strip_counter(lines, npc, sorted(label for n, label in kill_labels(lines) if n == npc))
            touched = True
        if rel in SCRIPT_PATCHES:
            text = "\n".join(lines)
            for old, new, times in SCRIPT_PATCHES[rel]:
                if text.count(old) != times:
                    sys.exit(f"{rel}: o script mudou, esperava {times}x: {old!r}")
                text = text.replace(old, new)
            lines = text.split("\n")
            touched = True
        if touched:
            changed[rel] = "\n".join(lines)

    # cópias sem os MVPs + lista de remoção
    if STOCK_DIR.exists():
        for old in sorted(STOCK_DIR.rglob("*.txt")):
            old.unlink()
    for rel, text in changed.items():
        out = STOCK_DIR / rel[len("npc/"):]
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(text.encode("utf-8", errors="surrogateescape"))
    REMOVE.write_text(
        "# GERADO por tools/gen_mvp.py: scripts de spawn trocados pelas cópias em npc/mvpstock\n"
        "# (iguais, sem as linhas dos MVPs, que o NPC cacadas_mvp passa a spawnar).\n"
        + "".join(f"{rel}\n" for rel in sorted(changed)), encoding="utf-8", newline="\n")

    # tabela: chave estável por (mapa, mob, n-ésimo)
    seen = defaultdict(int)
    rows = []
    for s in sorted(spawns, key=lambda s: (s[0], s[5])):
        k = seen[(s[0], s[5])]
        seen[(s[0], s[5])] += 1
        rows.append(s + (f"{s[0]}_{s[5]}_{k}",))
    rows = [r + ("", 0) for r in rows]
    for npc, mp, ids, d1, d2, by_kills in GROUPS:
        rows += [(mp, 0, 0, 0, 0, mid, d1, d2, "", f"{mp}_{mid}_0", npc, by_kills) for mid in ids]
    arrays = [("$@ccm_map$", 0, True), ("$@ccm_x", 1, False), ("$@ccm_y", 2, False), ("$@ccm_xs", 3, False),
              ("$@ccm_ys", 4, False), ("$@ccm_mob", 5, False), ("$@ccm_d1", 6, False), ("$@ccm_d2", 7, False),
              ("$@ccm_key$", 9, True), ("$@ccm_grp$", 10, True), ("$@ccm_bykill", 11, False)]
    out = [
        "// GERADO por tools/gen_mvp.py a partir dos scripts de spawn da imagem do servidor -- NAO EDITAR A MAO.",
        f"// {len(rows)} spawns de MVP em {len(changed)} scripts. Tempos em segundos (delay1 + rand(delay2)).",
        "function\tscript\tF_CCM_Table\t{",
    ]
    out += [f"\tdeletearray {name};" for name, _, _ in arrays]
    for start in range(0, len(rows), CHUNK):
        part = rows[start:start + CHUNK]
        for name, col, is_str in arrays:
            vals = ", ".join((f'"{r[col]}"' if is_str else str(r[col])) for r in part)
            out.append(f"\tsetarray {name}[{start}], {vals};")
    out += ["\treturn;", "}", ""]
    TABLE.write_text("\n".join(out), encoding="utf-8", newline="\n")
    print(f"{len(rows)} spawns de MVP, {len(changed)} scripts trocados -> {TABLE.name}, {REMOVE.name}, npc/mvpstock/")


if __name__ == "__main__":
    main()
