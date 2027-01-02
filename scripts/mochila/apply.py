"""Runner dos micro-patches Mochila. Chamado pelo build.sh DEPOIS do
patch-client.sh: python3 scripts/mochila/apply.py "$APP" "$RB"
Cada modulo expoe apply(root, rb) idempotente (guardas proprios)."""
import sys
from pathlib import Path

import theme, inventory, equipment, storage, tooltip, cashshop, cacadas, affix_workshop, mercado, loja, autosell, selo, bot, scroll_memory, wheel_speed, badges, item_icons, item_menu, item_slot, inventory_tabs, storage_tabs, inventory_plus, item_grid, hud_button_dock, recycle_bin, observatorio, reciclagem, cartas, forja, bestiario, alvo, legado, arsenal, compendio, guia_quests, atributos, album, hidden_window, caixa, bossnia, treino, dps, alquimia, cozinha, armario, banco, tudo, habilidades, guia_classe, resumo_caca, loot_counter, lootfiltro, protecoes, editor_itens, editor_monstros, mapa_monstros, editor_npcs, atlas, tooltips, atalhos, carta, renomear, ordem_selecao, kafra_organizar, configs, viagem, hom_aggressive, touch, chat, fit_screen, posicoes, quest_widget, troca, grupo, eventos, dungeons, ferreiro, tecelao, encantador, expcard, caixas, ceu, cashshop_window, winresize_nativas, nomes, dano, hotbar, descanso, ambiente, menu_esc, ponte, kafra_peso, chao, efeitos_mapa, monstros, quick_slot, buffs, dados, window_stack

def main():
    root, rb = Path(sys.argv[1]), Path(sys.argv[2])
    for mod in (theme, tooltip, cashshop, inventory, equipment, storage, cacadas, affix_workshop, mercado, loja, autosell, selo, bot, scroll_memory, wheel_speed, badges, item_icons, item_menu, item_slot, inventory_tabs, storage_tabs, inventory_plus, item_grid, hud_button_dock, recycle_bin, observatorio, reciclagem, cartas, forja, bestiario, alvo, legado, arsenal, compendio, guia_quests, atributos, album, hidden_window, caixa, bossnia, treino, dps, alquimia, cozinha, armario, banco, tudo, habilidades, guia_classe, resumo_caca, loot_counter, lootfiltro, protecoes, editor_itens, editor_monstros, mapa_monstros, editor_npcs, atlas, tooltips, atalhos, carta, renomear, ordem_selecao, kafra_organizar, configs, viagem, hom_aggressive, touch, chat, fit_screen, posicoes, quest_widget, troca, grupo, eventos, dungeons, ferreiro, tecelao, encantador, expcard, caixas, ceu, cashshop_window, winresize_nativas, nomes, dano, hotbar, descanso, ambiente, menu_esc, ponte, kafra_peso, chao, efeitos_mapa, monstros, quick_slot, buffs, dados, window_stack):
        mod.apply(root, rb)

if __name__ == "__main__":
    main()
