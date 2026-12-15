"""Cash Shop (#680): tooltip padrão do item na janela nativa da loja de cash.

A janela é o `CashShop` do roBrowser (o mod cash-shop-extended só fornece catálogo e NPCs no servidor).
Cada item da vitrine e do carrinho ganha o `ItemTooltip` no hover (com o preço na linha de nota) e o detalhe
nativo no clique direito pelo `ItemSlot.showInfo`. Sai o `title` do navegador, que abria por cima do tooltip.

Usa os atalhos globais (`__itemTooltip`, `__itemSlot`) para não importar nada no CashShop. Idempotente.
"""
from pathlib import Path

from selo import add_after, add_before


def apply(root: Path, rb: Path):
    path = rb / 'src/UI/Components/CashShop/CashShop.js'
    s = path.read_text(encoding='utf-8')

    # Vitrine: a lista é refeita (innerHTML) a cada aba, página e busca, então cada passada liga elementos novos.
    s = add_before(s, "\t_processContent(content);\n};\n\nCashShop.initPagination",
                   "\t// #680: tooltip padrão do item em cada vitrine, com o preço na nota\n"
                   "\tif (globalThis.__itemTooltip) content.querySelectorAll('.item').forEach(el => {\n"
                   "\t\tel.removeAttribute('title');\n"
                   "\t\tconst id = parseInt(el.getAttribute('data-index'), 10);\n"
                   "\t\tconst sold = items.find(i => i.itemId === id);\n"
                   "\t\tglobalThis.__itemTooltip.attach(el, { ITID: id, IsIdentified: 1 }, { note: sold ? `Preço: ${sold.price} C` : '' });\n"
                   "\t});\n",
                   "#680: tooltip padrão do item em cada vitrine", path)

    # Carrinho: o item entra uma vez; a quantidade é lida a cada hover.
    s = add_after(s, "\t\t\t_processContent(itemsList);\n",
                  "\t\t\t// #680: tooltip padrão no item do carrinho e detalhe nativo no clique direito\n"
                  "\t\t\tconst cartEl = itemsList.querySelector(`.item[data-index=\"${itemId}\"]`);\n"
                  "\t\t\tif (cartEl && globalThis.__itemTooltip) {\n"
                  "\t\t\t\tconst info = { ITID: itemId, IsIdentified: 1 };\n"
                  "\t\t\t\tglobalThis.__itemTooltip.attach(cartEl, info, { note: () => {\n"
                  "\t\t\t\t\tconst inCart = CashShop.cartItem.find(i => i.itemId === itemId);\n"
                  "\t\t\t\t\treturn inCart ? `Quantidade: ${inCart.amount} · ${inCart.price * inCart.amount} C` : '';\n"
                  "\t\t\t\t} });\n"
                  "\t\t\t\tcartEl.addEventListener('contextmenu', ev => { ev.preventDefault(); ev.stopPropagation(); globalThis.__itemSlot?.showInfo(info); });\n"
                  "\t\t\t}\n",
                  "#680: tooltip padrão no item do carrinho", path)

    # Clique direito na vitrine: o detalhe pelo ItemSlot (fecha o tooltip e alterna como nas outras janelas).
    s = add_after(s, "\tconst it = DB.getItemInfo(item.itemId);\n\tit.ITID = item.itemId;\n\tit.IsIdentified = true;\n",
                  "\t// #680: mesmo detalhe das outras janelas com item\n"
                  "\tif (globalThis.__itemSlot) { globalThis.__itemSlot.showInfo({ ITID: item.itemId, IsIdentified: 1 }); return false; }\n",
                  "#680: mesmo detalhe das outras janelas", path)
    # O alternar do ItemSlot olha `ItemInfo.__active`; a checagem nativa (só pelo uid) fecharia antes dele.
    s = add_before(s, "\t// Don't add the same UI twice, remove it\n\tif (ItemInfo.uid === item.itemId) {",
                   "\t// #680: o ItemSlot.showInfo abaixo já alterna abrir/fechar\n"
                   "\tif (!globalThis.__itemSlot)\n",
                   "#680: o ItemSlot.showInfo abaixo", path)

    # Arrastar para o carrinho: o tooltip some junto com a caixinha nativa.
    s = add_after(s, "function onItemOut() {\n",
                  "\tglobalThis.__itemTooltip?.hide();   // #680\n",
                  "__itemTooltip?.hide();   // #680", path)

    path.write_bytes(s.encode('utf-8'))
    print('cashshop: tooltip padrão na loja de cash (#680)')
