-- Midgard: desfaz o schema 'core' v1 (ro-source/docs/midgard/, M0-12).
-- A DDL de criação vive em src/map/midgard/midgard.cpp (fonte de verdade) e é aplicada pelo
-- próprio map-server no boot. Este arquivo apaga SOMENTE as tabelas `midgard_*`.
-- Faça backup antes (ragnarokoffline.app/scripts/midgard/backup.sh full --authorized) e rode
-- com o servidor parado. Na próxima subida, o map-server recria o schema vazio.
DROP TABLE IF EXISTS `midgard_metric_hour`;
DROP TABLE IF EXISTS `midgard_config_history`;
DROP TABLE IF EXISTS `midgard_config`;
DROP TABLE IF EXISTS `midgard_item_origin`;
DROP TABLE IF EXISTS `midgard_event`;
DELETE FROM `midgard_schema` WHERE `module` = 'core';
DROP TABLE IF EXISTS `midgard_schema`;
DROP TABLE IF EXISTS `midgard_item_touched`;
DROP TABLE IF EXISTS `midgard_enhancement`;
DROP TABLE IF EXISTS `midgard_bestiary`;
DROP TABLE IF EXISTS `midgard_mvp`;
DROP TABLE IF EXISTS `midgard_legacy`;
DROP TABLE IF EXISTS `midgard_board`;
DROP TABLE IF EXISTS `midgard_arsenal`;
DROP TABLE IF EXISTS `midgard_album`;
DROP TABLE IF EXISTS `midgard_album_combo`;
DROP TABLE IF EXISTS `midgard_album_combo_def`;
DROP TABLE IF EXISTS `midgard_box`;
DROP TABLE IF EXISTS `midgard_client_data`;
DROP TABLE IF EXISTS `midgard_item_kafra`;
DROP TABLE IF EXISTS `midgard_atlas_note`;
DROP TABLE IF EXISTS `midgard_atlas_fav`;
DROP TABLE IF EXISTS `midgard_atlas_group`;
DROP TABLE IF EXISTS `midgard_dps_measure`;
DROP TABLE IF EXISTS `midgard_skill_build`;
DROP TABLE IF EXISTS `midgard_caixas_item`;
DROP TABLE IF EXISTS `midgard_caixas_cash`;
DROP TABLE IF EXISTS `midgard_caixas_cashcat`;
DROP TABLE IF EXISTS `midgard_caixas_cashitem`;
DROP TABLE IF EXISTS `midgard_atlas_recent`;
DROP TABLE IF EXISTS `midgard_mercado_item`;
DROP TABLE IF EXISTS `midgard_mercado_meta`;
DROP TABLE IF EXISTS `midgard_loot`;
DROP TABLE IF EXISTS `midgard_grupo_conta`;
DROP TABLE IF EXISTS `midgard_lootf_rule`;
DROP TABLE IF EXISTS `midgard_lootf_hist`;
DROP TABLE IF EXISTS `midgard_lootf_pass`;
DROP TABLE IF EXISTS `midgard_itemedit_item`;
DROP TABLE IF EXISTS `midgard_itemedit_hist`;
DROP TABLE IF EXISTS `midgard_itemedit_combo`;
DROP TABLE IF EXISTS `midgard_itemedit_novo`;
DROP TABLE IF EXISTS `midgard_itemedit_view`;
DROP TABLE IF EXISTS `midgard_mobedit_drop`;
DROP TABLE IF EXISTS `midgard_mobedit_hist`;
DROP TABLE IF EXISTS `midgard_mobedit_attr`;
DROP TABLE IF EXISTS `midgard_mobedit_attr_hist`;
DROP TABLE IF EXISTS `midgard_mobedit_novo`;
DROP TABLE IF EXISTS `midgard_mobedit_extra`;
DROP TABLE IF EXISTS `midgard_mobedit_extra_hist`;
DROP TABLE IF EXISTS `midgard_mobedit_luta`;
DROP TABLE IF EXISTS `midgard_mobedit_luta_hist`;
DROP TABLE IF EXISTS `midgard_mapmobs`;
DROP TABLE IF EXISTS `midgard_mapmobs_hist`;
