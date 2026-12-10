"""Renomear personagem na seleção de personagem (#197).

Botão "Renomear" na CharSelectV4: pede o nome numa InputBox, confirma e manda o
pacote nativo 0x8fc (CH_REQ_CHANGE_CHARACTERNAME, packetver >= 20111101). O
char-server do rAthena responde 0x8fd e, se deu certo, reenvia a lista de
personagens (o nome novo aparece sozinho). Servidor: scripts/apply-renomear.py
libera a troca sem limite e com grupo/clã.
"""
import sys

from selo import add_after, add_before

CHARSELECT = "src/UI/Components/CharSelect/CharSelectCommon.js"

EDITS = {
    "src/Network/PacketStructure.js": [
        ("PACKET.HC.ACK_CHANGE_CHARNAME.size = 4;\n", """
// 0x8fc -- renomear (#197)
PACKET.CH.REQ_CHANGE_CHARACTERNAME = function PACKET_CH_REQ_CHANGE_CHARACTERNAME() {
	this.GID = 0;
	this.szCharName = '';
};
PACKET.CH.REQ_CHANGE_CHARACTERNAME.prototype.build = function () {
	const pkt_buf = new BinaryWriter(2 + 4 + 24);

	pkt_buf.writeShort(0x8fc);
	pkt_buf.writeULong(this.GID);
	pkt_buf.writeString(this.szCharName, 24);
	return pkt_buf;
};

// 0x8fd -- resposta do renomear (#197)
PACKET.HC.ACK_CHANGE_CHARACTERNAME = function PACKET_HC_ACK_CHANGE_CHARACTERNAME(fp, end) {
	this.result = fp.readLong();
};
PACKET.HC.ACK_CHANGE_CHARACTERNAME.size = 6;
""", "PACKET.CH.REQ_CHANGE_CHARACTERNAME"),
    ],
    "src/Network/PacketRegister.js": [
        ("\t0x290: PACKET.HC.ACK_CHANGE_CHARNAME,\n",
         "\t0x8fd: PACKET.HC.ACK_CHANGE_CHARACTERNAME, // renomear (#197)\n", "PACKET.HC.ACK_CHANGE_CHARACTERNAME"),
    ],
    "src/Engine/CharEngine.js": [
        ("\t\tNetwork.hookPacket(PACKET.HC.CHARLIST_NOTIFY, onCharListNotify);\n",
         "\t\tNetwork.hookPacket(PACKET.HC.ACK_CHANGE_CHARACTERNAME, onRenameAnswer); // renomear (#197)\n",
         "onRenameAnswer); // renomear"),
        ("\tCharSelect.onCancelDeleteRequest = onCancelDeleteRequest;\n",
         "\tCharSelect.onRenameRequest = onRenameRequest; // renomear (#197)\n", "CharSelect.onRenameRequest"),
        ("/**\n * Player selection successful, get mapserver information to connect\n", None, None),
    ],
    CHARSELECT: [
        # botão (só a V4 tem o .rename no HTML)
        ("\t\t\troot.querySelector('.finaldelete').addEventListener('click', suppress);\n\n\t\t\t// Bind canvas\n\t\t\tfor (let i = 0; i < 15; i++) {\n",
         None, None),
        # InputBox aberta: as teclas são dela (Enter não pode entrar no jogo)
        ("\tComponent.onKeyDown = function onKeyDown(event) {\n",
         "\t\tif (InputBox.__active) return true; // renomear (#197)\n", "InputBox.__active) return true; // renomear"),
        ("import PACKETVER from 'Network/PacketVerManager.js';\n",
         "import InputBox from 'UI/Components/InputBox/InputBox.js'; // renomear (#197)\n", "import InputBox from"),
        # sem personagem no slot: esconde
        ("\t\t\troot.querySelector('.ok').style.display = 'none';\n\t\t\tconst countdown = root.querySelector(`.timedelete.slot${_index}`);\n",
         None, None),
        # com personagem: mostra (some sozinho via CSS durante a exclusão agendada)
        ("\t\troot.querySelector('.ok').style.display = 'block';\n\n\t\tcharinfo.querySelector('.map')",
         None, None),
        ("\t/* ------------------------------------------------------------------ *\n\t * Delete-reservation flow (V2 / V3 / V4)\n",
         None, None),
    ],
}

ENGINE_FUNCS = """/**
 * Renomear personagem (#197): 0x8fc com o nome novo; o servidor responde 0x8fd.
 *
 * @param {number} charID
 * @param {string} name
 */
function onRenameRequest(charID, name) {
	const pkt = new PACKET.CH.REQ_CHANGE_CHARACTERNAME();
	pkt.GID = charID;
	pkt.szCharName = name;
	Network.sendPacket(pkt);
}

/**
 * Resposta do renomear. Se deu certo o servidor reenvia a lista de personagens.
 *
 * @param {object} pkt - PACKET.HC.ACK_CHANGE_CHARACTERNAME
 */
function onRenameAnswer(pkt) {
	CharSelect.renameAnswer(pkt.result);
}

"""

RENAME_FUNCS = """	/* ------------------------------------------------------------------ *
	 * Renomear personagem (#197)
	 * ------------------------------------------------------------------ */

	const RENAME_ERRORS = {
		1: 'Este personagem não pode mais ser renomeado.',
		2: 'Dados do personagem incorretos. Tente de novo.',
		3: 'Não foi possível trocar o nome.',
		4: 'Esse nome já está em uso. Escolha outro.',
		5: 'Saia do clã para trocar o nome.',
		6: 'Saia do grupo para trocar o nome.',
		7: 'Nome longo demais (máximo de 23 caracteres).',
		8: 'O nome tem caracteres inválidos.',
		9: 'A troca de nome está bloqueada.'
	};

	let _renameTo = '';

	/**
	 * Botão Renomear: pede o nome, confirma e envia
	 */
	function rename() {
		const info = _slots[_index];
		if (_disable_UI !== false || !info || info.DeleteDate) {
			return;
		}
		InputBox.append();
		InputBox.setType('text', false, info.name);
		const inputRoot = InputBox.getRoot();
		inputRoot.querySelector('.text').textContent = `Novo nome para ${info.name}:`;
		inputRoot.querySelector('input').maxLength = 23;
		InputBox.onSubmitRequest = value => {
			InputBox.remove();
			const name = String(value).trim();
			if (!name || name === info.name) {
				return;
			}
			Component.off('keydown');
			UIManager.showPromptBox(
				`Trocar o nome de "${info.name}" para "${name}"?`,
				'ok',
				'cancel',
				() => {
					_renameTo = name;
					Component.onRenameRequest(info.GID, name);
				},
				() => Component.on('keydown')
			);
		};
	}

	/**
	 * Resposta do servidor ao renomear
	 *
	 * @param {number} result - 0 = trocado
	 */
	Component.renameAnswer = function renameAnswer(result) {
		Component.on('keydown');
		if (result === 0) {
			UIManager.showMessageBox(`Nome trocado para ${_renameTo}.`, 'ok');
		} else {
			UIManager.showMessageBox(RENAME_ERRORS[result] || `Não foi possível trocar o nome (erro ${result}).`, 'ok');
		}
		_renameTo = '';
	};

	Component.onRenameRequest = function onRenameRequest() {};

"""

HTML_BTN = """			<ui-button
				class="btn rename"
				bg="select_character_ver3/bt_info_normal.bmp"
				hover="select_character_ver3/bt_info_over.bmp"
				down="select_character_ver3/bt_info_press.bmp"
			><span>Renomear</span></ui-button>
"""

CSS = """
/* Renomear (#197): no lugar do "excluir de vez", que só aparece com exclusão agendada */
#CharSelectV4 .btn.rename {
	position: absolute;
	right: 33px;
	top: 330px;
	width: 131px;
	height: 24px;
	background-repeat: no-repeat;
	background-color: transparent;
	border: 0;
	text-align: center;
	line-height: 24px;
}
#CharSelectV4 .canceldelete[style*="block"] ~ .rename,
#CharSelectV4 .finaldelete[style*="block"] ~ .rename {
	display: none !important;
}
"""


def _after_first_line(s, anchor, block, marker, path):
    """Põe `block` logo depois da 1ª linha de `anchor` (o resto da âncora só garante que é único)."""
    if marker in s:
        return s
    if s.count(anchor) != 1:
        sys.exit(f"renomear: âncora não encontrada ou repetida em {path}: {anchor[:60]!r}")
    cut = anchor.index("\n") + 1
    return s.replace(anchor, anchor[:cut] + block + anchor[cut:], 1)


def apply(root, rb):
    for file, edits in EDITS.items():
        path = rb / file
        s = path.read_text(encoding="utf-8")
        for anchor, block, marker in edits:
            if block is not None:
                s = add_after(s, anchor, block, marker, path)
        if file == "src/Engine/CharEngine.js":
            s = add_before(s, edits[2][0], ENGINE_FUNCS, "function onRenameRequest(charID, name)", path)
        if file == CHARSELECT:
            s = _after_first_line(s, edits[0][0],
                                  "\t\t\troot.querySelector('.rename')?.addEventListener('click', rename); // renomear (#197)\n",
                                  "addEventListener('click', rename)", path)
            s = _after_first_line(s, edits[3][0],
                                  "\t\t\tconst renameBtn = root.querySelector('.rename'); // renomear (#197)\n"
                                  "\t\t\tif (renameBtn) renameBtn.style.display = 'none';\n",
                                  "renameBtn) renameBtn.style.display = 'none'", path)
            s = _after_first_line(s, edits[4][0],
                                  "\t\tconst renameBtn = root.querySelector('.rename'); // renomear (#197)\n"
                                  "\t\tif (renameBtn) renameBtn.style.display = info.DeleteDate ? 'none' : 'block';\n",
                                  "renameBtn.style.display = info.DeleteDate", path)
            s = add_before(s, edits[5][0], RENAME_FUNCS, "Component.renameAnswer = function renameAnswer", path)
        path.write_bytes(s.encode("utf-8"))

    html = rb / "src/UI/Components/CharSelect/CharSelectV4/CharSelectV4.html"
    s = html.read_text(encoding="utf-8")
    s = add_before(s, "\t\t\t<ui-button\n\t\t\t\tclass=\"btn ok\"", HTML_BTN, "class=\"btn rename\"", html)
    html.write_bytes(s.encode("utf-8"))

    css = rb / "src/UI/Components/CharSelect/CharSelectV4/CharSelectV4.css"
    s = css.read_text(encoding="utf-8")
    if "#CharSelectV4 .btn.rename" not in s:
        s = s.rstrip("\n") + "\n" + CSS
    css.write_bytes(s.encode("utf-8"))
    print("installed Renomear na seleção de personagem (#197)")
