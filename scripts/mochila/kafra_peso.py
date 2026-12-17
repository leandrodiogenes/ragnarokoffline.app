"""Kafra com peso cheio (#784): o item recusado não some da tela e a falha aparece na tela, não só no chat.

Com peso cheio (ou sem vaga), o rAthena deixa o item na Kafra e manda `clif_storageitemremoved(index, 0)` +
`clif_additem(..., fail)`. O roBrowser tratava o "removi 0" só para pilha: equipamento (sem `count`) era tirado da
grade da Kafra mesmo continuando no depósito (voltava ao recarregar). E o aviso de falha ia só para o chat.

- StorageCommon.removeItem e StorageFilter.removeItem: `count === 0` não tira nada.
- Item.js (onItemPickAnswer): falha também na tela, pelo aviso de resultado na janela da Kafra (UiTheme.winToast,
  UI-PADROES.md → "Aviso de resultado na janela") quando ela está aberta, ou no topo da tela (NotifyCenter.aviso).
Depois do carta.py (NotifyCenter no Item.js) e do theme.py (UiTheme). Idempotente."""
from selo import add_after, add_before

AVISO = """/**
 * #784: falha ao pegar ou tirar item, na tela e não só no chat. Com a Kafra aberta, na própria janela dela
 * (o item continua no depósito); senão, no topo da tela. Códigos do pc_additem: 2 peso, 4 vaga, 5/7 quantidade.
 */
function avisaNaoCarrega(result) {
	const motivo = result === 2 ? 'Peso cheio' : result === 4 ? 'Mochila sem vaga'
		: result === 5 || result === 7 ? 'Limite de quantidade desse item' : 'Não deu para carregar o item';
	const kafra = Storage.getUI?.();
	if (kafra?.__active) {
		UiTheme.winToast(kafra, `${motivo}: o item continua na Kafra.`, 'bad');
		return;
	}
	NotifyCenter.aviso({ icon: '⚖', title: motivo, text: 'O item não foi para a mochila.' });
}

"""


def apply(root, rb):
    edits = {
        "src/UI/Components/Storage/StorageCommon.js": [
            (add_after, "\tComponent.removeItem = function removeItem(index, count) {",
             "\n\t\t// #784: retirada recusada (peso cheio, sem vaga) chega como \"removi 0\"; equipamento (sem count) sumia da tela.\n"
             "\t\tif (count === 0) {\n\t\t\tconst k = getItemIndexById(index);\n\t\t\treturn k < 0 ? null : _list[k];\n\t\t}",
             "#784: retirada recusada"),
        ],
        "src/UI/Components/Storage/StorageV3/StorageFilter.js": [
            (add_after, "\tremoveItem(index, count) {",
             "\n\t\tif (count === 0) {\n\t\t\treturn;   // #784: retirada recusada (peso cheio) não tira nada da aba\n\t\t}",
             "#784: retirada recusada"),
        ],
        "src/Engine/MapEngine/Item.js": [
            (add_after, "import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';",
             "\nimport UiTheme from 'UI/Components/UiTheme/UiTheme.js'; // #784: aviso de falha na janela da Kafra",
             "#784: aviso de falha na janela da Kafra"),
            (add_before, "function onItemPickAnswer(pkt) {", AVISO, "function avisaNaoCarrega("),
            (add_after, "\t\tChatBox.addText(DB.getMessage(53), ChatBox.TYPE.ERROR, ChatBox.FILTER.ITEM);",
             "\n\t\tavisaNaoCarrega(pkt.result); // #784: na tela, não só no chat", "avisaNaoCarrega(pkt.result)"),
        ],
    }
    for file, steps in edits.items():
        path = rb / file
        s = path.read_text(encoding="utf-8")
        for fn, anchor, block, guard in steps:
            s = fn(s, anchor, block, guard, path)
        path.write_bytes(s.encode("utf-8"))
    print("installed kafra_peso (#784: refused storage withdrawal stays; failure shown on screen)")
