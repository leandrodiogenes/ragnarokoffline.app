// Midgard -- núcleo nativo: schema, migrações, configuração e eventos.
// Decisões: ro-source/docs/midgard/DECISIONS.md (DEC-03, DEC-07).
//
// Regras das migrações:
//  - Cada passo tem uma versão e é idempotente (IF NOT EXISTS): DDL do MariaDB faz commit
//    implícito, então um passo interrompido é refeito por inteiro no próximo boot.
//  - A versão só é gravada depois de todos os comandos do passo darem certo.
//  - Nunca editar um passo já publicado; mudanças entram como passo novo.
//  - Banco com versão maior que a deste binário: o Midgard não liga (não rebaixa schema).
//  - Desfazer o v1: sql-files/midgard/core_v1_down.sql (apaga só tabelas `midgard_*`).
//
// As consultas usam a conexão do próprio map-server (mmysql_handle) e são síncronas:
// eventos frequentes devem ir por queue_event() (gravação em lote por timer).

#include "midgard.hpp"
#include "bossnia.hpp"
#include "treino.hpp"
#include "dungeon_motor.hpp"
#include "dpsmeter.hpp"
#include "loot.hpp"
#include "lootfiltro.hpp"
#include "itemedit.hpp"
#include "skill_builds.hpp"
#include "grupo.hpp"

#include <algorithm>
#include <chrono>
#include <cinttypes>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <map>
#include <utility>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>

#include "../chrif.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "bestiary.hpp"
#include "caixa.hpp"
#include "caixas.hpp"
#include "mercado.hpp"
#include "mobedit.hpp"
#include "mapmobs.hpp"
#include "npcedit.hpp"
#include "item_guard.hpp"
#include "alquimia.hpp"
#include "cozinha.hpp"
#include "ferreiro.hpp"
#include "tecelao.hpp"
#include "encantador.hpp"
#include "forge.hpp"
#include "abates.hpp"
#include "album.hpp"
#include "armario.hpp"
#include "banco.hpp"
#include "tudo.hpp"
#include "arsenal.hpp"
#include "legacy.hpp"
#include "lounge.hpp"
#include "prosa.hpp"
#include "missao.hpp"
#include "observatory.hpp"
#include "recycling.hpp"

// Só existe no build de teste (scripts/midgard/selftest.cpp).
void midgard_selftest() __attribute__((weak));

namespace midgard {

namespace {

constexpr const char* CORE = "core";
constexpr t_tick FLUSH_INTERVAL = 10 * 1000;
constexpr size_t FLUSH_AT = 500;          ///< fila com isso grava na hora
constexpr size_t QUEUE_LIMIT = 20000;     ///< acima disso, novos eventos são recusados (log)

struct s_step {
	uint32 version;
	const char* summary;
	std::vector<const char*> statements;
};

const char* const SCHEMA_TABLE =
	"CREATE TABLE IF NOT EXISTS `midgard_schema` ("
	" `module` varchar(32) CHARACTER SET ascii NOT NULL,"
	" `version` int unsigned NOT NULL,"
	" `applied_at` datetime NOT NULL,"
	" PRIMARY KEY (`module`)"
	") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4";

const std::vector<s_step>& core_steps() {
	static const std::vector<s_step> steps = {
		{ 1, "eventos, origem de item e configuração", {
			// Journal de eventos. operation_id é único: repetir a mesma operação não grava duas vezes.
			// created_at em UTC. payload é JSON (LONGTEXT validado).
			"CREATE TABLE IF NOT EXISTS `midgard_event` ("
			" `event_id` bigint unsigned NOT NULL AUTO_INCREMENT,"
			" `operation_id` varchar(64) CHARACTER SET ascii NOT NULL,"
			" `event_type` varchar(48) CHARACTER SET ascii NOT NULL,"
			" `source` varchar(32) CHARACTER SET ascii NOT NULL,"
			" `account_id` int unsigned NOT NULL DEFAULT '0',"
			" `char_id` int unsigned NOT NULL DEFAULT '0',"
			" `map` varchar(16) CHARACTER SET ascii NOT NULL DEFAULT '',"
			" `config_version` int unsigned NOT NULL DEFAULT '0',"
			" `created_at` datetime(3) NOT NULL,"
			" `payload` longtext NULL CHECK (`payload` IS NULL OR JSON_VALID(`payload`)),"
			" PRIMARY KEY (`event_id`),"
			" UNIQUE KEY `operation_id` (`operation_id`),"
			" KEY `account_time` (`account_id`, `created_at`),"
			" KEY `type_time` (`event_type`, `created_at`)"
			") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

			// Origem imutável de cada instância (chave: unique_id do item, DEC-04).
			// Item sem linha aqui = origem desconhecida (legado); nada é inventado.
			"CREATE TABLE IF NOT EXISTS `midgard_item_origin` ("
			" `unique_id` bigint unsigned NOT NULL,"
			" `nameid` int unsigned NOT NULL,"
			" `origin` varchar(16) CHARACTER SET ascii NOT NULL,"
			" `origin_ref` int NOT NULL DEFAULT '0',"
			" `account_id` int unsigned NOT NULL DEFAULT '0',"
			" `char_id` int unsigned NOT NULL DEFAULT '0',"
			" `map` varchar(16) CHARACTER SET ascii NOT NULL DEFAULT '',"
			" `event_id` bigint unsigned NULL,"
			" `created_at` datetime(3) NOT NULL,"
			" PRIMARY KEY (`unique_id`),"
			" KEY `origin` (`origin`, `origin_ref`)"
			") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

			// Parâmetros configuráveis por módulo (flags, balanceamento). Cada mudança sobe a versão
			// da linha e vai para o histórico, que permite voltar um parâmetro sem desfazer conquistas.
			"CREATE TABLE IF NOT EXISTS `midgard_config` ("
			" `module` varchar(32) CHARACTER SET ascii NOT NULL,"
			" `cfg_key` varchar(64) CHARACTER SET ascii NOT NULL,"
			" `value_int` bigint NULL,"
			" `value_str` varchar(1024) NULL,"
			" `version` int unsigned NOT NULL DEFAULT '1',"
			" `updated_at` datetime(3) NOT NULL,"
			" `updated_by` varchar(32) NOT NULL DEFAULT '',"
			" PRIMARY KEY (`module`, `cfg_key`)"
			") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

			"CREATE TABLE IF NOT EXISTS `midgard_config_history` ("
			" `id` bigint unsigned NOT NULL AUTO_INCREMENT,"
			" `module` varchar(32) CHARACTER SET ascii NOT NULL,"
			" `cfg_key` varchar(64) CHARACTER SET ascii NOT NULL,"
			" `version` int unsigned NOT NULL,"
			" `value_int` bigint NULL,"
			" `value_str` varchar(1024) NULL,"
			" `changed_at` datetime(3) NOT NULL,"
			" `changed_by` varchar(32) NOT NULL DEFAULT '',"
			" PRIMARY KEY (`id`),"
			" KEY `param` (`module`, `cfg_key`, `version`)"
			") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
		} },
		{ 2, "detalhe da origem do item", {
			"ALTER TABLE `midgard_item_origin`"
			" ADD COLUMN IF NOT EXISTS `detail` varchar(64) CHARACTER SET ascii NOT NULL DEFAULT '' AFTER `origin_ref`",
		} },
		// Observatório (F1): totais por hora; colunas explicadas em observatory.hpp.
		{ 3, "totais por hora do Observatório", {
			"CREATE TABLE IF NOT EXISTS `midgard_metric_hour` ("
			" `hour` datetime NOT NULL,"
			" `account_id` int unsigned NOT NULL,"
			" `char_id` int unsigned NOT NULL,"
			" `metric` varchar(16) CHARACTER SET ascii NOT NULL,"
			" `kind` varchar(16) CHARACTER SET ascii NOT NULL DEFAULT '',"
			" `detail` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',"
			" `map` varchar(16) CHARACTER SET ascii NOT NULL DEFAULT '',"
			" `auto` tinyint unsigned NOT NULL DEFAULT '0',"
			" `qty` bigint NOT NULL DEFAULT '0',"
			" `amount_in` bigint NOT NULL DEFAULT '0',"
			" `amount_out` bigint NOT NULL DEFAULT '0',"
			" PRIMARY KEY (`char_id`, `metric`, `hour`, `kind`, `detail`, `map`, `auto`)"
			") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
		} },
		// Depósito no saldo do Mercado em 06/12/2026, gravado como gasto antes do obs_transfer().
		{ 4, "corrige depósito contado como gasto", {
			"UPDATE IGNORE `midgard_metric_hour` SET `kind` = 'bank' WHERE `char_id` = 150006 AND `metric` = 'zeny'"
			" AND `hour` = '2026-12-06 20:00:00' AND `kind` = 'script' AND `detail` = 'mercado_ctrl'"
			" AND `amount_in` = 0 AND `amount_out` = 35748333",
		} },
		// Saques da bolsa dos companions em 06/12/2026, gravados como ganho antes do companion_purse().
		{ 5, "corrige saques da bolsa dos companions", {
			"UPDATE IGNORE `midgard_metric_hour` SET `kind` = 'bank' WHERE `metric` = 'zeny' AND `kind` = 'script'"
			" AND `detail` = 'CompanionLife' AND `amount_out` = 0 AND ("
			"(`char_id` = 150006 AND `hour` = '2026-12-06 20:00:00' AND `amount_in` = 2500000)"
			" OR (`char_id` = 150001 AND `hour` = '2026-12-06 23:00:00' AND `map` = 'nif_dun02' AND `qty` = 2 AND `amount_in` = 2100000))",
		} },
		// A reciclagem automática não toca em item que já passou pela Oficina, Selo etc. (DEC-10).
		{ 6, "itens alterados no lugar", {
			"CREATE TABLE IF NOT EXISTS `midgard_item_touched` ("
			" `unique_id` bigint unsigned NOT NULL,"
			" `touched_at` datetime NOT NULL,"
			" PRIMARY KEY (`unique_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
		} },
		// Falhas acumuladas por item e modalidade; valem só para o nível alvo (DEC-13).
		{ 7, "contador de aprimoramento", {
			"CREATE TABLE IF NOT EXISTS `midgard_enhancement` ("
			" `unique_id` bigint unsigned NOT NULL,"
			" `mode` varchar(16) NOT NULL,"
			" `target` int NOT NULL,"
			" `failures` int unsigned NOT NULL,"
			" `updated_at` datetime NOT NULL,"
			" PRIMARY KEY (`unique_id`, `mode`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
		} },
		// Histórico das oficinas, tirado dos eventos, e zeny da Forja que estava sem origem (#77).
		{ 8, "oficinas no Observatório", {
			"INSERT IGNORE INTO `midgard_metric_hour` (`hour`, `account_id`, `char_id`, `metric`, `kind`, `detail`, `map`, `auto`, `qty`, `amount_in`, `amount_out`)"
			" SELECT DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') h, e.`account_id`, e.`char_id`, 'workshop', SUBSTRING_INDEX(e.`event_type`, '.', 1) k, COALESCE(JSON_VALUE(`payload`, '$.target'), '') d, e.`map`,"
			" COALESCE((SELECT MAX(o.`auto`) FROM `midgard_metric_hour` o WHERE o.`char_id` = e.`char_id` AND o.`metric` = 'online' AND o.`hour` = DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') AND o.`map` = e.`map`), 0) a,"
			" COUNT(*), SUM(JSON_VALUE(`payload`, '$.hit')), 0 FROM `midgard_event` e WHERE e.`event_type` IN ('refine.attempt', 'grade.attempt', 'enchant.attempt') GROUP BY h, e.`account_id`, e.`char_id`, k, d, e.`map`, a",
			"INSERT IGNORE INTO `midgard_metric_hour` (`hour`, `account_id`, `char_id`, `metric`, `kind`, `detail`, `map`, `auto`, `qty`, `amount_in`, `amount_out`)"
			" SELECT DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') h, e.`account_id`, e.`char_id`, 'dust', SUBSTRING_INDEX(e.`event_type`, '.', 1) k, '' d, e.`map`,"
			" COALESCE((SELECT MAX(o.`auto`) FROM `midgard_metric_hour` o WHERE o.`char_id` = e.`char_id` AND o.`metric` = 'online' AND o.`hour` = DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') AND o.`map` = e.`map`), 0) a,"
			" COUNT(*), 0, SUM(JSON_VALUE(`payload`, '$.dust')) FROM `midgard_event` e WHERE e.`event_type` IN ('refine.attempt', 'grade.attempt', 'enchant.attempt') AND JSON_VALUE(`payload`, '$.dust') > 0 GROUP BY h, e.`account_id`, e.`char_id`, k, d, e.`map`, a",
			"INSERT IGNORE INTO `midgard_metric_hour` (`hour`, `account_id`, `char_id`, `metric`, `kind`, `detail`, `map`, `auto`, `qty`, `amount_in`, `amount_out`)"
			" SELECT DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') h, e.`account_id`, e.`char_id`, 'material', SUBSTRING_INDEX(e.`event_type`, '.', 1) k, JSON_VALUE(`payload`, '$.ore') d, e.`map`,"
			" COALESCE((SELECT MAX(o.`auto`) FROM `midgard_metric_hour` o WHERE o.`char_id` = e.`char_id` AND o.`metric` = 'online' AND o.`hour` = DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') AND o.`map` = e.`map`), 0) a,"
			" COUNT(*), 0, SUM(COALESCE(JSON_VALUE(`payload`, '$.ores'), 1)) FROM `midgard_event` e WHERE e.`event_type` IN ('refine.attempt', 'grade.attempt') GROUP BY h, e.`account_id`, e.`char_id`, k, d, e.`map`, a",
			"INSERT IGNORE INTO `midgard_metric_hour` (`hour`, `account_id`, `char_id`, `metric`, `kind`, `detail`, `map`, `auto`, `qty`, `amount_in`, `amount_out`)"
			" SELECT DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') h, e.`account_id`, e.`char_id`, 'workshop', 'recycle' k, '' d, e.`map`,"
			" COALESCE((SELECT MAX(o.`auto`) FROM `midgard_metric_hour` o WHERE o.`char_id` = e.`char_id` AND o.`metric` = 'online' AND o.`hour` = DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') AND o.`map` = e.`map`), 0) a,"
			" SUM(JSON_LENGTH(`payload`, '$.items')), 0, 0 FROM `midgard_event` e WHERE e.`event_type` LIKE 'recycling.%' GROUP BY h, e.`account_id`, e.`char_id`, k, d, e.`map`, a",
			"INSERT IGNORE INTO `midgard_metric_hour` (`hour`, `account_id`, `char_id`, `metric`, `kind`, `detail`, `map`, `auto`, `qty`, `amount_in`, `amount_out`)"
			" SELECT DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') h, e.`account_id`, e.`char_id`, 'dust', IF(e.`event_type` = 'recycling.auto', 'recycle_auto', 'recycle') k, '' d, e.`map`,"
			" COALESCE((SELECT MAX(o.`auto`) FROM `midgard_metric_hour` o WHERE o.`char_id` = e.`char_id` AND o.`metric` = 'online' AND o.`hour` = DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') AND o.`map` = e.`map`), 0) a,"
			" COUNT(*), SUM(JSON_VALUE(`payload`, '$.dust')), 0 FROM `midgard_event` e WHERE e.`event_type` LIKE 'recycling.%' AND JSON_VALUE(`payload`, '$.dust') > 0 GROUP BY h, e.`account_id`, e.`char_id`, k, d, e.`map`, a",
			"INSERT IGNORE INTO `midgard_metric_hour` (`hour`, `account_id`, `char_id`, `metric`, `kind`, `detail`, `map`, `auto`, `qty`, `amount_in`, `amount_out`)"
			" SELECT DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') h, e.`account_id`, e.`char_id`, 'essence', IF(e.`event_type` = 'recycling.auto', 'recycle_auto', 'recycle') k, '' d, e.`map`,"
			" COALESCE((SELECT MAX(o.`auto`) FROM `midgard_metric_hour` o WHERE o.`char_id` = e.`char_id` AND o.`metric` = 'online' AND o.`hour` = DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') AND o.`map` = e.`map`), 0) a,"
			" COUNT(*), SUM(JSON_VALUE(`payload`, '$.card')), 0 FROM `midgard_event` e WHERE e.`event_type` LIKE 'recycling.%' AND JSON_VALUE(`payload`, '$.card') > 0 GROUP BY h, e.`account_id`, e.`char_id`, k, d, e.`map`, a",
			"INSERT IGNORE INTO `midgard_metric_hour` (`hour`, `account_id`, `char_id`, `metric`, `kind`, `detail`, `map`, `auto`, `qty`, `amount_in`, `amount_out`)"
			" SELECT DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') h, e.`account_id`, e.`char_id`, 'essence', 'cards' k, '' d, e.`map`,"
			" COALESCE((SELECT MAX(o.`auto`) FROM `midgard_metric_hour` o WHERE o.`char_id` = e.`char_id` AND o.`metric` = 'online' AND o.`hour` = DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') AND o.`map` = e.`map`), 0) a,"
			" COUNT(*), 0, SUM(JSON_VALUE(`payload`, '$.cost')) FROM `midgard_event` e WHERE e.`event_type` IN ('cards.remove', 'cards.move') GROUP BY h, e.`account_id`, e.`char_id`, k, d, e.`map`, a",
			// Todo o zeny de 'consume' desde então era da Forja (mesma soma dos eventos): troca pelo valor separado.
			"INSERT IGNORE INTO `midgard_metric_hour` (`hour`, `account_id`, `char_id`, `metric`, `kind`, `detail`, `map`, `auto`, `qty`, `amount_in`, `amount_out`)"
			" SELECT DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') h, e.`account_id`, e.`char_id`, 'zeny', 'consume' k, CONCAT('forge:', SUBSTRING_INDEX(e.`event_type`, '.', 1)) d, e.`map`,"
			" COALESCE((SELECT MAX(o.`auto`) FROM `midgard_metric_hour` o WHERE o.`char_id` = e.`char_id` AND o.`metric` = 'online' AND o.`hour` = DATE_FORMAT(e.`created_at`, '%Y-%m-%d %H:00:00') AND o.`map` = e.`map`), 0) a,"
			" COUNT(*), 0, SUM(JSON_VALUE(`payload`, '$.zeny')) FROM `midgard_event` e WHERE e.`event_type` IN ('refine.attempt', 'grade.attempt', 'enchant.attempt', 'enchant.remove') AND JSON_VALUE(`payload`, '$.zeny') > 0 GROUP BY h, e.`account_id`, e.`char_id`, k, d, e.`map`, a",
			"DELETE FROM `midgard_metric_hour` WHERE `metric` = 'zeny' AND `kind` = 'consume' AND `detail` = '' AND `hour` >= '2026-12-07 03:00:00'",
			"UPDATE IGNORE `midgard_metric_hour` SET `detail` = 'forge:buy' WHERE `metric` = 'zeny' AND `kind` = 'barter' AND `detail` = '' AND `hour` >= '2026-12-07 18:00:00'",
		} },
		// Bestiário (DEC-19): abates por conta, começando pelo que o Observatório já contou.
		{ 9, "bestiário", {
			"CREATE TABLE IF NOT EXISTS `midgard_bestiary` ("
			" `account_id` int unsigned NOT NULL,"
			" `mob_id` int unsigned NOT NULL,"
			" `kills` bigint unsigned NOT NULL DEFAULT '0',"
			" `claimed` tinyint unsigned NOT NULL DEFAULT '0',"
			" PRIMARY KEY (`account_id`, `mob_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
			"INSERT IGNORE INTO `midgard_bestiary` (`account_id`, `mob_id`, `kills`) SELECT `account_id`, CAST(`detail` AS UNSIGNED) m, SUM(`qty`) FROM `midgard_metric_hour`"
			" WHERE `metric` = 'kill' AND `kind` IN ('mob', 'mvp') GROUP BY `account_id`, m",
		} },
		// MVP dos mapas normais nasce por script (mod cacadas) e era contado como invocado. Todos os 'mvp_summon' até aqui eram deles.
		{ 10, "MVPs das Caçadas no bestiário", {
			"INSERT INTO `midgard_bestiary` (`account_id`, `mob_id`, `kills`) SELECT `account_id`, CAST(`detail` AS UNSIGNED) m, SUM(`qty`) FROM `midgard_metric_hour`"
			" WHERE `metric` = 'kill' AND `kind` = 'mvp_summon' GROUP BY `account_id`, m ON DUPLICATE KEY UPDATE `kills` = `kills` + VALUES(`kills`)",
			"UPDATE IGNORE `midgard_metric_hour` SET `kind` = 'mvp' WHERE `metric` = 'kill' AND `kind` = 'mvp_summon'",
		} },
		// Maestria de MVPs (DEC-20). O primeiro abate vem do Observatório; estrelas e tempo começam do zero.
		{ 11, "maestria de MVPs", {
			"CREATE TABLE IF NOT EXISTS `midgard_mvp` ("
			" `account_id` int unsigned NOT NULL,"
			" `mob_id` int unsigned NOT NULL,"
			" `stars` tinyint unsigned NOT NULL DEFAULT '0',"
			" `claimed` tinyint unsigned NOT NULL DEFAULT '0',"
			" `best_ms` int unsigned NOT NULL DEFAULT '0',"
			" `best_char` varchar(30) NOT NULL DEFAULT '',"
			" `first_at` datetime NOT NULL,"
			" PRIMARY KEY (`account_id`, `mob_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
			"INSERT IGNORE INTO `midgard_mvp` (`account_id`, `mob_id`, `first_at`) SELECT `account_id`, CAST(`detail` AS UNSIGNED) m, MIN(`hour`) FROM `midgard_metric_hour`"
			" WHERE `metric` = 'kill' AND `kind` = 'mvp' GROUP BY `account_id`, m",
		} },
		// Legado de classes (DEC-21). Os personagens atuais entram no boot (legacy_init).
		{ 12, "legado de classes", {
			"CREATE TABLE IF NOT EXISTS `midgard_legacy` ("
			" `account_id` int unsigned NOT NULL,"
			" `path` tinyint unsigned NOT NULL,"
			" `level` smallint unsigned NOT NULL DEFAULT '0',"
			" `who` varchar(30) NOT NULL DEFAULT '',"
			" `claimed` tinyint unsigned NOT NULL DEFAULT '0',"
			" PRIMARY KEY (`account_id`, `path`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
		} },
		// Tabuleiro de Legado (DEC-22), um por personagem.
		{ 13, "tabuleiro de legado", {
			"CREATE TABLE IF NOT EXISTS `midgard_board` ("
			" `char_id` int unsigned NOT NULL,"
			" `account_id` int unsigned NOT NULL,"
			" `layout` varchar(100) NOT NULL DEFAULT '-',"
			" PRIMARY KEY (`char_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
		} },
		// Arsenal (DEC-23): nameid com mapa vazio = item registrado; nameid 0 com mapa = coleção do mapa já paga.
		// O histórico vem do que os personagens já pegaram do chão.
		{ 14, "arsenal", {
			"CREATE TABLE IF NOT EXISTS `midgard_arsenal` ("
			" `account_id` int unsigned NOT NULL,"
			" `nameid` int unsigned NOT NULL,"
			" `map` varchar(16) NOT NULL DEFAULT '',"
			" `claimed` tinyint unsigned NOT NULL DEFAULT '0',"
			" `first_at` datetime NOT NULL,"
			" PRIMARY KEY (`account_id`, `nameid`, `map`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
			"INSERT IGNORE INTO `midgard_arsenal` (`account_id`, `nameid`, `map`, `claimed`, `first_at`)"
			" SELECT c.`account_id`, p.`nameid`, '', 0, MIN(p.`time`) FROM `picklog` p JOIN `char` c ON c.`char_id` = p.`char_id`"
			" WHERE p.`type` = 'P' AND p.`amount` > 0 GROUP BY c.`account_id`, p.`nameid`",
		} },
		// #100: as peças Lava tiradas da bolsa dos companions ficaram sem origem de loot; o Arsenal recebe os drops com afixo já guardados.
		{ 15, "loot dos companions e drops com afixo", {
			"UPDATE `midgard_item_origin` SET `detail` = 'CompanionLoot' WHERE `origin` = 'script' AND `detail` = 'CompanionLife'"
			" AND `nameid` IN (15378, 15379, 15380, 20935, 20936, 20937, 22199, 22200, 22201)",
			"INSERT IGNORE INTO `midgard_arsenal` (`account_id`, `nameid`, `map`, `claimed`, `first_at`)"
			" SELECT `account_id`, `nameid`, '', 0, MIN(`created_at`) FROM `midgard_item_origin`"
			" WHERE `origin` = 'script' AND `detail` IN ('AffixForge_Drops', 'CompanionLoot') AND `account_id` > 0 GROUP BY `account_id`, `nameid`",
		} },
		// Álbum de Cartas (DEC-29): cópias por conta, combos ativos e definição dos combos. A migração do mod item-collection-ui é a #156.
		{ 16, "album de cartas", {
			"CREATE TABLE IF NOT EXISTS `midgard_album` ("
			" `account_id` int unsigned NOT NULL,"
			" `nameid` int unsigned NOT NULL,"
			" `copies` int unsigned NOT NULL DEFAULT '0',"
			" `updated_at` datetime NOT NULL,"
			" PRIMARY KEY (`account_id`, `nameid`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
			"CREATE TABLE IF NOT EXISTS `midgard_album_combo` ("
			" `account_id` int unsigned NOT NULL,"
			" `combo_id` int unsigned NOT NULL,"
			" `active` tinyint unsigned NOT NULL DEFAULT '0',"
			" `updated_at` datetime NOT NULL,"
			" PRIMARY KEY (`account_id`, `combo_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
			"CREATE TABLE IF NOT EXISTS `midgard_album_combo_def` ("
			" `combo_id` int unsigned NOT NULL,"
			" `name` varchar(60) NOT NULL,"
			" `need` tinyint unsigned NOT NULL DEFAULT '3',"
			" `cards` varchar(200) NOT NULL DEFAULT '',"
			" `bonus` varchar(500) NOT NULL DEFAULT '[]',"
			" `script` varchar(440) NOT NULL DEFAULT '',"
			" `updated_at` datetime NOT NULL,"
			" PRIMARY KEY (`combo_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
		} },
		// Álbum (#155): os 15 combos propostos (patches/album/combos_propostos.json, junto com os do passo 19). Depois ficam editáveis pela janela (GM).
		{ 17, "combos do album", {
			"INSERT IGNORE INTO `midgard_album_combo_def` (`combo_id`, `name`, `need`, `cards`, `bonus`, `script`, `updated_at`) VALUES "
			"(1000,'Campos de Prontera',3,'4001,4006,4002,4003,4014,4009,4010','13:3,19:3','',UTC_TIMESTAMP()),"
			"(1001,'Esgotos de Prontera',3,'4016,4026,4050,4012,4020,4028,4296,4128','9:3,6:5','',UTC_TIMESTAMP()),"
			"(1002,'Bosque de Payon',3,'4044,4074,300127,4052,4100,4103,4131','9:3,16:5','',UTC_TIMESTAMP()),"
			"(1003,'Pirâmides de Morroc',3,'4106,4116,4107,4112,4097,4144','11:4,20:5','',UTC_TIMESTAMP()),"
			"(1004,'Esfinge',3,'4099,4104,4126,4081,4236','10:4,19:5','',UTC_TIMESTAMP()),"
			"(1005,'Fúria dos Orcs',3,'4066,4256,4255,4322,4375,4085,4071,4135,4143','8:5,0:25','',UTC_TIMESTAMP()),"
			"(1006,'Glast Heim',3,'4133,4136,4190,4141,4140,4320,4168','4:5,24:5','',UTC_TIMESTAMP()),"
			"(1007,'Torre de Geffen',3,'4109,4102,4127,4110,4122,4171,4142','11:3,1:20','',UTC_TIMESTAMP()),"
			"(1008,'Mar de Byalan',3,'4049,4055,4095,4093,4027,4089,4077,4137','12:3,7:10','',UTC_TIMESTAMP()),"
			"(1009,'Torre do Relógio',3,'4299,4244,4313,4185,4205,4237,4238','12:2,18:3','',UTC_TIMESTAMP()),"
			"(1010,'Formigueiro',3,'4043,4013,4018,4053,4087,4198,4146','19:5,5:5','',UTC_TIMESTAMP()),"
			"(1011,'Laboratório de Lighthalzen',1,'4346,4347,4349,4351,4350,4348','14:2','',UTC_TIMESTAMP()),"
			"(1012,'Jardim Selvagem',3,'4080,4030,4280,4083,4035,4079,4224','21:20,10:2','',UTC_TIMESTAMP()),"
			"(1013,'Ninho de Dragões',3,'4118,4120,4279,4158,4178,4380,4381,4384,4386','25:5,8:2','',UTC_TIMESTAMP()),"
			"(1014,'Caçadores de MVP',1,'4147,4142,4131,4121,4132,4123,4146,4144,4128','14:3,26:5','',UTC_TIMESTAMP())",
		} },
		// Álbum (#156): traz o álbum do mod item-collection-ui (mod store da conta, client.c.<carta> = cópias), lido na primeira subida
		// com este binário. Não apaga nada do mod; linha que já existe no Álbum fica como está. @albui migrate repete e mostra o relatório.
		{ 18, "album do item-collection-ui", {
			"INSERT IGNORE INTO `midgard_album` (`account_id`, `nameid`, `copies`, `updated_at`)"
			" SELECT `owner`, CAST(SUBSTRING(`path`, 10) AS UNSIGNED), GREATEST(0, IF(`kind` = 's', CAST(`str` AS SIGNED), `num`)), UTC_TIMESTAMP()"
			" FROM `mod_store` WHERE `mod_name` = 'item-collection-ui' AND `scope` = 1 AND `path` LIKE 'client.c.%'"
			" AND CAST(SUBSTRING(`path`, 10) AS UNSIGNED) > 0",
		} },
		// Álbum (#180): mais 18 combos aprovados em 2026-12-09, na escala que o usuário deu aos 15 primeiros. Regionais com uma
		// carta de MVP (3 cópias), só de MVP (1 cópia), um de drop e um de EXP. Cartas de monstros que nascem no servidor.
		{ 19, "combos novos do album", {
			"INSERT IGNORE INTO `midgard_album_combo_def` (`combo_id`, `name`, `need`, `cards`, `bonus`, `script`, `updated_at`) VALUES "
			"(1015,'Niflheim',3,'4176,4181,4191,4193,4214,4278,4294,4321,4276','23:50,19:15','',UTC_TIMESTAMP()),"
			"(1016,'Mina de Einbroch',3,'4332,4333,4334,4335,4336,4337,4338,4339,4340,4342','10:30,2:3000','',UTC_TIMESTAMP()),"
			"(1017,'Vulcão de Thor',3,'4426,4427,4428,4429,4431,4432,4433,4434,4430','0:150,16:15','',UTC_TIMESTAMP()),"
			"(1018,'Templo de Odin',3,'4389,4390,4404,4405,4406,4407','1:150,20:20','',UTC_TIMESTAMP()),"
			"(1019,'Amatsu',3,'4160,4172,4175,4208,4230,4286,4287,4263','6:40,15:10','',UTC_TIMESTAMP()),"
			"(1020,'Gonryun',3,'4117,4154,4217,4232,4233,4258,4262,4281,4327,4330','13:30,16:10','',UTC_TIMESTAMP()),"
			"(1021,'Ilha da Tartaruga',3,'4220,4227,4246,4311,4315,4319,4331,4305','4:60,19:20','',UTC_TIMESTAMP()),"
			"(1022,'Abadia',3,'4435,4436,4437,4438,4439,4440,4441','1:100,22:30','',UTC_TIMESTAMP()),"
			"(1023,'Kiel Hyre',3,'4253,4400,4401,4402,4403','18:5,7:30','',UTC_TIMESTAMP()),"
			"(1024,'Heróis do Laboratório',1,'4357,4359,4361,4363,4365,4367','14:15,19:10','',UTC_TIMESTAMP()),"
			"(1025,'Transcendentais',1,'4560,4561,4562,4563,4564,4565,4566','0:80,1:80,18:5','',UTC_TIMESTAMP()),"
			"(1026,'Senhores das Trevas',1,'4147,4168,4276,4134,4142','23:30,26:20','',UTC_TIMESTAMP()),"
			"(1027,'Dinastia dos Faraós',1,'4144,4236,4148,4652','11:20,1:80','',UTC_TIMESTAMP()),"
			"(1028,'Rainhas Insetos',1,'4146,4128,4132,4507,4509','6:30,15:8','',UTC_TIMESTAMP()),"
			"(1029,'Guardiões dos Feudos',1,'4578,4574,4580,4576','14:10,26:20','',UTC_TIMESTAMP()),"
			"(1030,'Pesadelo de Midgard',1,'300262,300377,300248,300281,300217,300021,300007','14:10,27:10,28:10','',UTC_TIMESTAMP()),"
			"(1031,'Caçadores de Tesouro',3,'4196,4206,4219,4215,4415,4468,4152,4326,4376','27:15,13:10','',UTC_TIMESTAMP()),"
			"(1032,'Sábios da Caça',2,'4151,4164,4204,4221,4235,4245,4249,4267,4275','28:10','',UTC_TIMESTAMP())",
		} },
		// Caixa de Itens (#186): conteúdo de cada caixa pela unique_id dela, num texto só (caixa.cpp: encode/decode).
		// Uma linha por caixa: cada operação regrava a caixa inteira num comando, depois de salvar o personagem.
		{ 20, "caixa de itens", {
			"CREATE TABLE IF NOT EXISTS `midgard_box` ("
			" `uid` bigint unsigned NOT NULL,"
			" `account_id` int unsigned NOT NULL DEFAULT '0',"
			" `char_id` int unsigned NOT NULL DEFAULT '0',"
			" `name` varchar(100) NOT NULL DEFAULT '',"
			" `items` text NOT NULL,"
			" `created_at` datetime NOT NULL,"
			" `updated_at` datetime NOT NULL,"
			" PRIMARY KEY (`uid`),"
			" KEY `account_id` (`account_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
		} },
		// Dados que moravam só no navegador (#279, #280): chave e valor, protocolo em client_data.hpp. scope 1 = conta, 2 = personagem.
		{ 21, "dados do client", {
			"CREATE TABLE IF NOT EXISTS `midgard_client_data` ("
			" `scope` tinyint unsigned NOT NULL,"
			" `owner` int unsigned NOT NULL,"
			" `space` varchar(16) NOT NULL,"
			" `k` varchar(160) NOT NULL,"
			" `v` varchar(200) NOT NULL,"
			" `updated_at` datetime NOT NULL,"
			" PRIMARY KEY (`scope`, `owner`, `space`, `k`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Equipamento que já saiu da Kafra (#284): a reciclagem automática e o Auto Sell podem deixá-lo de fora (item_guard.hpp).
		{ 22, "marca da Kafra", {
			"CREATE TABLE IF NOT EXISTS `midgard_item_kafra` ("
			" `unique_id` bigint unsigned NOT NULL,"
			" `marked_at` datetime NOT NULL,"
			" PRIMARY KEY (`unique_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
		} },
		// Atlas de mapas (épico 22, atlas.hpp): títulos e notas da conta, favoritos (char_id 0 = da conta), grupos e recentes.
		// Traz os favoritos do mod world-map-teleport (worldfav.<mapa> no mod store): os globais viram favoritos de toda conta que
		// tem personagem; os de personagem continuam do personagem.
		{ 23, "Atlas de mapas", {
			"CREATE TABLE IF NOT EXISTS `midgard_atlas_note` ("
			" `account_id` int unsigned NOT NULL,"
			" `map` varchar(16) CHARACTER SET ascii NOT NULL,"
			" `title` varchar(40) NOT NULL DEFAULT '',"
			" `note` varchar(180) NOT NULL DEFAULT '',"
			" `updated_at` datetime NOT NULL,"
			" PRIMARY KEY (`account_id`, `map`)"
			") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
			"CREATE TABLE IF NOT EXISTS `midgard_atlas_fav` ("
			" `account_id` int unsigned NOT NULL,"
			" `char_id` int unsigned NOT NULL DEFAULT '0',"
			" `map` varchar(16) CHARACTER SET ascii NOT NULL,"
			" `grp` smallint unsigned NOT NULL DEFAULT '0',"
			" `ord` smallint unsigned NOT NULL DEFAULT '0',"
			" `targets` varchar(120) CHARACTER SET ascii NOT NULL DEFAULT '',"
			" `added_at` datetime NOT NULL,"
			" PRIMARY KEY (`account_id`, `char_id`, `map`)"
			") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
			"CREATE TABLE IF NOT EXISTS `midgard_atlas_group` ("
			" `account_id` int unsigned NOT NULL,"
			" `id` smallint unsigned NOT NULL,"
			" `name` varchar(20) NOT NULL,"
			" `color` char(7) CHARACTER SET ascii NOT NULL,"
			" PRIMARY KEY (`account_id`, `id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
			"CREATE TABLE IF NOT EXISTS `midgard_atlas_recent` ("
			" `char_id` int unsigned NOT NULL,"
			" `map` varchar(16) CHARACTER SET ascii NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`char_id`, `map`),"
			" KEY `char_at` (`char_id`, `at`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
			"INSERT IGNORE INTO `midgard_atlas_fav` (`account_id`, `char_id`, `map`, `grp`, `ord`, `targets`, `added_at`)"
			" SELECT `c`.`account_id`, `c`.`char_id`, SUBSTRING(`m`.`path`, 10), 0, 0, '', UTC_TIMESTAMP()"
			" FROM `mod_store` `m` JOIN `char` `c` ON `c`.`char_id` = `m`.`owner`"
			" WHERE `m`.`mod_name` = 'world-map-teleport' AND `m`.`scope` = 2 AND `m`.`path` LIKE 'worldfav.%' AND CHAR_LENGTH(`m`.`path`) BETWEEN 10 AND 24",
			"INSERT IGNORE INTO `midgard_atlas_fav` (`account_id`, `char_id`, `map`, `grp`, `ord`, `targets`, `added_at`)"
			" SELECT DISTINCT `c`.`account_id`, 0, SUBSTRING(`m`.`path`, 10), 0, 0, '', UTC_TIMESTAMP()"
			" FROM `mod_store` `m` JOIN `char` `c`"
			" WHERE `m`.`mod_name` = 'world-map-teleport' AND `m`.`scope` = 0 AND `m`.`path` LIKE 'worldfav.%' AND CHAR_LENGTH(`m`.`path`) BETWEEN 10 AND 24",
		} },
		// Atlas (#356): recentes com origem. 0 = todo mapa em que entrou (gravado pelo servidor ao carregar), 1 = teleporte pelo Atlas.
		{ 24, "Atlas: origem dos recentes", {
			"ALTER TABLE `midgard_atlas_recent` ADD COLUMN `src` tinyint unsigned NOT NULL DEFAULT '0' AFTER `char_id`,"
			" DROP PRIMARY KEY, ADD PRIMARY KEY (`char_id`, `src`, `map`)",
		} },
		// Medidor de DPS (#605): dano real por uso de cada skill por tipo de monstro, para o Sugerir do Auto Caça.
		{ 25, "Medidor de DPS: medida por skill", {
			"CREATE TABLE IF NOT EXISTS `midgard_dps_measure` ("
			" `char_id` int unsigned NOT NULL,"
			" `skill_id` smallint unsigned NOT NULL,"
			" `race` tinyint unsigned NOT NULL,"
			" `size` tinyint unsigned NOT NULL,"
			" `uses` int unsigned NOT NULL DEFAULT '0',"
			" `dmg` bigint unsigned NOT NULL DEFAULT '0',"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`char_id`, `skill_id`, `race`, `size`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
		} },
		// Builds de habilidade (épico 43, skill_builds.hpp): por conta; textos livres em base64url, alvo e caminho em "skill:nível".
		{ 26, "Builds de habilidade", {
			"CREATE TABLE IF NOT EXISTS `midgard_skill_build` ("
			" `id` int unsigned NOT NULL AUTO_INCREMENT,"
			" `account_id` int unsigned NOT NULL,"
			" `job` smallint unsigned NOT NULL,"
			" `author` varchar(16) NOT NULL DEFAULT 'voce',"
			" `auto` tinyint unsigned NOT NULL DEFAULT '0',"
			" `name` varchar(120) NOT NULL,"
			" `tags` varchar(200) NOT NULL DEFAULT '~',"
			" `note` varchar(2400) NOT NULL DEFAULT '~',"
			" `target` text NOT NULL,"
			" `steps` text NOT NULL,"
			" `created_at` datetime NOT NULL,"
			" `updated_at` datetime NOT NULL,"
			" PRIMARY KEY (`id`),"
			" KEY `account_id` (`account_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Caixas do épico 50 (caixas.hpp): lista editável de cada caixa; peso -1 = regra de nível (Arsenal/Relicário).
		{ 27, "Caixas: listas editaveis", {
			"CREATE TABLE IF NOT EXISTS `midgard_caixas_item` ("
			" `box` varchar(12) NOT NULL,"
			" `item_id` int unsigned NOT NULL,"
			" `weight` int NOT NULL DEFAULT '-1',"
			" `active` tinyint unsigned NOT NULL DEFAULT '1',"
			" PRIMARY KEY (`box`, `item_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Loja de cash nativa (épico 50, fase 4): catálogo editável; state 0 automático, 1 mantido, 2 tirado.
		{ 28, "Loja de cash nativa", {
			"CREATE TABLE IF NOT EXISTS `midgard_caixas_cash` ("
			" `tab` tinyint unsigned NOT NULL,"
			" `item_id` int unsigned NOT NULL,"
			" `price` int unsigned NOT NULL,"
			" `state` tinyint unsigned NOT NULL DEFAULT '0',"
			" `why` varchar(8) NOT NULL DEFAULT '',"
			" `added` tinyint unsigned NOT NULL DEFAULT '0',"
			" PRIMARY KEY (`tab`, `item_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Cash Shop nova (#681): abas da janela (nome em encodeURIComponent) e a aba de cada item (sem linha = "Sem aba").
		{ 29, "Cash Shop: abas", {
			"CREATE TABLE IF NOT EXISTS `midgard_caixas_cashcat` ("
			" `id` smallint unsigned NOT NULL,"
			" `name` varchar(120) NOT NULL,"
			" `icon` int unsigned NOT NULL DEFAULT '0',"
			" `ord` smallint unsigned NOT NULL DEFAULT '0',"
			" PRIMARY KEY (`id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_caixas_cashitem` ("
			" `item_id` int unsigned NOT NULL,"
			" `cat` smallint unsigned NOT NULL,"
			" PRIMARY KEY (`item_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Mercado Central (#720): estado de cada item do motor (núcleo mercado_core, binário) e o que é do mercado todo.
		{ 30, "Mercado: motor da economia", {
			"CREATE TABLE IF NOT EXISTS `midgard_mercado_item` ("
			" `item_id` int unsigned NOT NULL,"
			" `estado` mediumblob NOT NULL,"
			" `atualizado` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,"
			" PRIMARY KEY (`item_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_mercado_meta` ("
			" `id` tinyint unsigned NOT NULL,"
			" `mundo` int unsigned NOT NULL,"
			" `nivel` int NOT NULL,"
			" `pago` text NOT NULL,"
			" `avisos` mediumtext NOT NULL,"
			" PRIMARY KEY (`id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Contador de Loot (épico 51, loot.hpp): a contagem atual, a de antes do último Limpar e as opções, por personagem.
		{ 31, "Contador de Loot", {
			"CREATE TABLE IF NOT EXISTS `midgard_loot` ("
			" `char_id` int unsigned NOT NULL,"
			" `cur` mediumtext NOT NULL,"
			" `last` mediumtext NOT NULL,"
			" `opts` text NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`char_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Grupo de personagens, F1 (#787, grupo.hpp): conta interna de cada personagem ligada à conta principal. Quem grava é a
		// ferramenta de migração (ro-source/tools/grupo_contas.py, com o jogo parado); o map-server só lê.
		{ 32, "Grupo: contas ligadas", {
			"CREATE TABLE IF NOT EXISTS `midgard_grupo_conta` ("
			" `account_id` int unsigned NOT NULL,"
			" `principal_id` int unsigned NOT NULL,"
			" `char_id` int unsigned NOT NULL,"
			" `criado` datetime NOT NULL,"
			" PRIMARY KEY (`account_id`),"
			" UNIQUE KEY `char_id` (`char_id`),"
			" KEY `principal_id` (`principal_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Filtro de Loot (épico 48, lootfiltro.hpp): regras da conta (mapa '*' = todo mapa), histórico por mapa e item, e os drops que
		// passaram pelas proteções. As opções ficam no midgard_client_data (espaço 'lootf').
		{ 33, "Filtro de Loot", {
			"CREATE TABLE IF NOT EXISTS `midgard_lootf_rule` ("
			" `account_id` int unsigned NOT NULL,"
			" `map` varchar(16) NOT NULL,"
			" `item_id` int unsigned NOT NULL,"
			" `kind` tinyint unsigned NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`account_id`, `map`, `item_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_lootf_hist` ("
			" `account_id` int unsigned NOT NULL,"
			" `map` varchar(16) NOT NULL,"
			" `item_id` int unsigned NOT NULL,"
			" `qty` bigint unsigned NOT NULL,"
			" `zeny` bigint unsigned NOT NULL,"
			" `last` datetime NOT NULL,"
			" PRIMARY KEY (`account_id`, `map`, `item_id`),"
			" KEY `last` (`last`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_lootf_pass` ("
			" `id` bigint unsigned NOT NULL AUTO_INCREMENT,"
			" `account_id` int unsigned NOT NULL,"
			" `at` datetime NOT NULL,"
			" `item_id` int unsigned NOT NULL,"
			" `map` varchar(16) NOT NULL,"
			" `why` varchar(8) NOT NULL,"
			" `opt` int NOT NULL,"
			" `val` int NOT NULL,"
			" PRIMARY KEY (`id`),"
			" KEY `account_at` (`account_id`, `at`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Editor de itens no jogo, fase 1 (épico 61, #928, itemedit.hpp): estado atual de cada item corrigido (campo NULL = original
		// do jogo; texto em encodeURIComponent) e a versão anterior de cada salvamento, para Desfazer e Histórico.
		{ 34, "Editor de itens", {
			"CREATE TABLE IF NOT EXISTS `midgard_itemedit_item` ("
			" `item_id` int unsigned NOT NULL,"
			" `n` text NULL, `d` mediumtext NULL, `i` varchar(400) NULL, `a` varchar(400) NULL, `c` varchar(8) NULL, `w` varchar(8) NULL,"
			" `criado` tinyint unsigned NOT NULL DEFAULT 0,"
			" `versao` int unsigned NOT NULL,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`item_id`),"
			" KEY `versao` (`versao`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_itemedit_hist` ("
			" `hid` bigint unsigned NOT NULL AUTO_INCREMENT,"
			" `item_id` int unsigned NOT NULL,"
			" `versao` int unsigned NOT NULL,"
			" `n` text NULL, `d` mediumtext NULL, `i` varchar(400) NULL, `a` varchar(400) NULL, `c` varchar(8) NULL, `w` varchar(8) NULL,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`hid`),"
			" KEY `item_id` (`item_id`, `hid`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Editor de itens, fase 2: Script, EquipScript e UnEquipScript (#934) e os dados do item_db (#936, `x`) editados (NULL = o do jogo).
		{ 35, "Editor de itens: scripts", {
			"ALTER TABLE `midgard_itemedit_item` ADD COLUMN `s` mediumtext NULL AFTER `w`, ADD COLUMN `e` mediumtext NULL AFTER `s`,"
			" ADD COLUMN `u` mediumtext NULL AFTER `e`, ADD COLUMN `x` varchar(600) NULL AFTER `u`",
			"ALTER TABLE `midgard_itemedit_hist` ADD COLUMN `s` mediumtext NULL AFTER `w`, ADD COLUMN `e` mediumtext NULL AFTER `s`,"
			" ADD COLUMN `u` mediumtext NULL AFTER `e`, ADD COLUMN `x` varchar(600) NULL AFTER `u`",
		} },
		// Editor de itens, combos (#938): conjunto nativo editado (chave = 1ª combinação original) ou criado (chave NULL).
		// Campo NULL = o do item_db; p = combinações "a,b;c,d"; nome e script em encodeURIComponent.
		{ 36, "Editor de itens: combos", {
			"CREATE TABLE IF NOT EXISTS `midgard_itemedit_combo` ("
			" `cid` int unsigned NOT NULL AUTO_INCREMENT,"
			" `chave` varchar(600) NULL,"
			" `nome` varchar(600) NULL, `p` text NULL, `s` mediumtext NULL,"
			" `off` tinyint unsigned NOT NULL DEFAULT 0,"
			" `versao` int unsigned NOT NULL,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`cid`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Editor de itens, itens criados (#940, DEC-37): IDs 2.900.000 a 2.999.999. estado 0 rascunho, 1 ativo, 2 desativado,
		// 3 excluído (a linha fica: o ID não volta). base = item copiado (0 = do zero); rasc = campos do rascunho ("k=v k=v").
		{ 37, "Editor de itens: itens criados", {
			"CREATE TABLE IF NOT EXISTS `midgard_itemedit_novo` ("
			" `item_id` int unsigned NOT NULL,"
			" `estado` tinyint unsigned NOT NULL DEFAULT 0,"
			" `base` int unsigned NOT NULL DEFAULT 0,"
			" `tipo` varchar(12) NOT NULL,"
			" `aegis` varchar(50) NOT NULL DEFAULT '',"
			" `rasc` mediumtext NULL,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`item_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Editor de itens, desenho próprio (#941, DEC-38): Views 9.000 a 9.999. peca h = chapéu, r = capa; arquivo = nome que o launcher
		// gravou (ro_<id>_<hash>). hist.f = arquivo que o View próprio do item usava naquela versão.
		{ 38, "Editor de itens: desenhos próprios", {
			"CREATE TABLE IF NOT EXISTS `midgard_itemedit_view` ("
			" `view` smallint unsigned NOT NULL,"
			" `peca` char(1) NOT NULL,"
			" `arquivo` varchar(40) NOT NULL,"
			" `versao` int unsigned NOT NULL,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`view`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"ALTER TABLE `midgard_itemedit_hist` ADD COLUMN `f` varchar(40) NULL AFTER `x`",
		} },
		// Editor de itens, camada do desenho próprio num item de Capa (#941, DEC-39): a automática, f sempre na frente, t sempre atrás.
		{ 39, "Editor de itens: camada dos desenhos próprios", {
			"ALTER TABLE `midgard_itemedit_view` ADD COLUMN `camada` char(1) NOT NULL DEFAULT 'a' AFTER `arquivo`",
			"ALTER TABLE `midgard_itemedit_hist` ADD COLUMN `fc` char(1) NULL AFTER `f`",
		} },
		// Drops editados no jogo (#942, DEC-40; mobedit.hpp): cadastro único do Editor de itens (Onde cai) e do Editor de monstros. rate = chance
		// final em 0,01%, 0 = tirado. hist: um grupo de linhas por salvamento (`op`), NULL = sem edição. itemedit_hist.op = o mesmo número.
		{ 40, "Editor de itens: onde cai", {
			"CREATE TABLE IF NOT EXISTS `midgard_mobedit_drop` ("
			" `mob_id` int unsigned NOT NULL,"
			" `item_id` int unsigned NOT NULL,"
			" `mvp` tinyint unsigned NOT NULL,"
			" `rate` smallint unsigned NOT NULL,"
			" `steal` tinyint unsigned NOT NULL DEFAULT 0,"
			" PRIMARY KEY (`mob_id`, `item_id`, `mvp`),"
			" KEY `item_id` (`item_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_mobedit_hist` ("
			" `hid` int unsigned NOT NULL AUTO_INCREMENT,"
			" `op` int unsigned NOT NULL,"
			" `mob_id` int unsigned NOT NULL,"
			" `item_id` int unsigned NOT NULL,"
			" `mvp` tinyint unsigned NOT NULL,"
			" `r0` smallint unsigned NULL, `s0` tinyint unsigned NULL,"
			" `r1` smallint unsigned NULL, `s1` tinyint unsigned NULL,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`hid`),"
			" KEY `item_id` (`item_id`, `op`),"
			" KEY `mob_id` (`mob_id`, `op`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"ALTER TABLE `midgard_itemedit_hist` ADD COLUMN `op` int unsigned NOT NULL DEFAULT 0 AFTER `fc`",
		} },
		// Atributos de monstro editados no jogo (#1047, DEC-42; mobedit.hpp): x = "chave.valor_...", só o que difere do mob_db.
		{ 41, "Editor de monstros: atributos", {
			"CREATE TABLE IF NOT EXISTS `midgard_mobedit_attr` ("
			" `mob_id` int unsigned NOT NULL,"
			" `x` varchar(600) NOT NULL,"
			" PRIMARY KEY (`mob_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_mobedit_attr_hist` ("
			" `hid` int unsigned NOT NULL AUTO_INCREMENT,"
			" `op` int unsigned NOT NULL,"
			" `mob_id` int unsigned NOT NULL,"
			" `x0` varchar(600) NOT NULL,"
			" `x1` varchar(600) NOT NULL,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`hid`),"
			" KEY `mob_id` (`mob_id`, `op`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Monstros criados (#1048) e aparência de qualquer monstro (#1049): formato do `x` no mobnovo.hpp.
		{ 42, "Editor de monstros: criar monstro e aparência", {
			"CREATE TABLE IF NOT EXISTS `midgard_mobedit_novo` ("
			" `mob_id` int unsigned NOT NULL,"
			" `estado` tinyint unsigned NOT NULL DEFAULT 1,"
			" `base` int unsigned NOT NULL DEFAULT 0,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`mob_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_mobedit_extra` ("
			" `mob_id` int unsigned NOT NULL,"
			" `x` varchar(1200) NOT NULL,"
			" PRIMARY KEY (`mob_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_mobedit_extra_hist` ("
			" `hid` int unsigned NOT NULL AUTO_INCREMENT,"
			" `op` int unsigned NOT NULL,"
			" `mob_id` int unsigned NOT NULL,"
			" `x0` varchar(1200) NOT NULL,"
			" `x1` varchar(1200) NOT NULL,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`hid`),"
			" KEY `mob_id` (`mob_id`, `op`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Habilidades, fases e tipo dos monstros (#1050, #1051): formato do `x` no mobluta.hpp.
		{ 43, "Editor de monstros: habilidades e fases", {
			"CREATE TABLE IF NOT EXISTS `midgard_mobedit_luta` ("
			" `mob_id` int unsigned NOT NULL,"
			" `x` text NOT NULL,"
			" PRIMARY KEY (`mob_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_mobedit_luta_hist` ("
			" `hid` int unsigned NOT NULL AUTO_INCREMENT,"
			" `op` int unsigned NOT NULL,"
			" `mob_id` int unsigned NOT NULL,"
			" `x0` text NOT NULL,"
			" `x1` text NOT NULL,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`hid`),"
			" KEY `mob_id` (`mob_id`, `op`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Quantidade que sai de cada item da caixa (#943, DEC-47): só vale para item que empilha.
		{ 44, "Caixas: quantidade por item", {
			"ALTER TABLE `midgard_caixas_item` ADD COLUMN `qmin` smallint unsigned NOT NULL DEFAULT 1, ADD COLUMN `qmax` smallint unsigned NOT NULL DEFAULT 1",
		} },
		// Monstros do mapa (#1055): só o que difere do jogo, um texto por mapa. Formato no mapmobs.hpp.
		{ 45, "Monstros do mapa", {
			"CREATE TABLE IF NOT EXISTS `midgard_mapmobs` ("
			" `map` varchar(11) NOT NULL,"
			" `x` mediumtext NOT NULL,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`map`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_mapmobs_hist` ("
			" `hid` int unsigned NOT NULL AUTO_INCREMENT,"
			" `map` varchar(11) NOT NULL,"
			" `x0` mediumtext NOT NULL,"
			" `x1` mediumtext NOT NULL,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`hid`),"
			" KEY `map` (`map`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Editor de NPCs (#1204): um texto por NPC, formato no npcedit.hpp. O primeiro já vem posto: o de alquimia (#1207).
		{ 46, "Editor de NPCs", {
			"CREATE TABLE IF NOT EXISTS `midgard_npcedit` ("
			" `id` int unsigned NOT NULL AUTO_INCREMENT,"
			" `x` mediumtext NOT NULL,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_npcedit_hist` ("
			" `hid` int unsigned NOT NULL AUTO_INCREMENT,"
			" `id` int unsigned NOT NULL,"
			" `x0` mediumtext NOT NULL,"
			" `x1` mediumtext NOT NULL,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`hid`),"
			" KEY `id` (`id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"INSERT IGNORE INTO `midgard_npcedit` (`id`, `x`, `por`, `at`) VALUES (1, 'e=1;n=Mestre%20Alquimista;m=arpg_hub;p=161.124;d=4;z=0;s=744;f=janela;w=Alquimia', 'Midgard', UTC_TIMESTAMP())",
			"INSERT INTO `midgard_npcedit_hist` (`id`, `x0`, `x1`, `por`, `at`) SELECT `id`, '', `x`, `por`, `at` FROM `midgard_npcedit` WHERE `id` = 1",
		} },
		// Desenho próprio de NPC (#1210): número -> arquivo em data/sprite/npc/. O AUTO_INCREMENT não devolve número apagado.
		{ 47, "Editor de NPCs: desenhos próprios", {
			"CREATE TABLE IF NOT EXISTS `midgard_npcedit_sprite` ("
			" `id` smallint unsigned NOT NULL AUTO_INCREMENT,"
			" `arquivo` varchar(24) NOT NULL,"
			" `nome` varchar(200) NOT NULL,"
			" `anda` tinyint unsigned NOT NULL DEFAULT 0,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`id`)"
			") ENGINE=InnoDB AUTO_INCREMENT=19123 DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Nome das artes de canto enviadas (#1240). fora = 1: apagada da galeria; o arquivo fica no PC.
		{ 48, "Editor de NPCs: artes de canto com nome", {
			"CREATE TABLE IF NOT EXISTS `midgard_npcedit_arte` ("
			" `arquivo` varchar(24) NOT NULL,"
			" `nome` varchar(200) NOT NULL,"
			" `fora` tinyint unsigned NOT NULL DEFAULT 0,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`arquivo`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Armário de visuais (épico 69, armario.hpp): coleção, conjuntos e desejos da conta; escolha de cada personagem. Visual = lugar + View.
		// topo/meio/baixo/capa: 0 = do equipamento, -1 = escondido, >0 = View. nome = base64url.
		{ 49, "Armário de visuais", {
			"CREATE TABLE IF NOT EXISTS `midgard_armario_visual` ("
			" `account_id` int unsigned NOT NULL,"
			" `lugar` tinyint unsigned NOT NULL,"
			" `view` int unsigned NOT NULL,"
			" `item_id` int unsigned NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`account_id`, `lugar`, `view`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_armario_desejo` ("
			" `account_id` int unsigned NOT NULL,"
			" `lugar` tinyint unsigned NOT NULL,"
			" `view` int unsigned NOT NULL,"
			" `item_id` int unsigned NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`account_id`, `lugar`, `view`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_armario_conjunto` ("
			" `id` int unsigned NOT NULL AUTO_INCREMENT,"
			" `account_id` int unsigned NOT NULL,"
			" `nome` varchar(160) NOT NULL,"
			" `topo` int NOT NULL DEFAULT 0,"
			" `meio` int NOT NULL DEFAULT 0,"
			" `baixo` int NOT NULL DEFAULT 0,"
			" `capa` int NOT NULL DEFAULT 0,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`id`),"
			" KEY `account_id` (`account_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_armario_char` ("
			" `char_id` int unsigned NOT NULL,"
			" `topo` int NOT NULL DEFAULT 0,"
			" `meio` int NOT NULL DEFAULT 0,"
			" `baixo` int NOT NULL DEFAULT 0,"
			" `capa` int NOT NULL DEFAULT 0,"
			" `conjunto` int unsigned NOT NULL DEFAULT 0,"
			" `sozinho` tinyint unsigned NOT NULL DEFAULT 0,"
			" `cidade` int unsigned NOT NULL DEFAULT 0,"
			" `caca` int unsigned NOT NULL DEFAULT 0,"
			" `onde` tinyint unsigned NOT NULL DEFAULT 0,"
			" PRIMARY KEY (`char_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Camadas do Armário (#1295): vários visuais no mesmo lugar e a ordem deles. Formato em armario.hpp; vazio = a ordem do jogo.
		{ 50, "Armário: camadas", {
			"ALTER TABLE `midgard_armario_conjunto` ADD COLUMN `pilha` varchar(255) NOT NULL DEFAULT '' AFTER `capa`",
			"ALTER TABLE `midgard_armario_char` ADD COLUMN `pilha` varchar(255) NOT NULL DEFAULT '' AFTER `capa`",
		} },
		{ 51, "Armário: conjunto da conta ou só dos personagens marcados", {
			"ALTER TABLE `midgard_armario_conjunto` ADD COLUMN `donos` varchar(600) NOT NULL DEFAULT '' AFTER `pilha`",
		} },
		// Banco de itens (épico 82, banco.hpp): o que a conta quer (1) ou não quer (2) incluir no servidor.
		{ 52, "Banco de itens: marcas", {
			"CREATE TABLE IF NOT EXISTS `midgard_banco_marca` ("
			" `account_id` int unsigned NOT NULL,"
			" `item_id` int unsigned NOT NULL,"
			" `marca` tinyint unsigned NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`account_id`, `item_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		{ 53, "Armário: registrar sozinho", {
			"CREATE TABLE IF NOT EXISTS `midgard_armario_conta` ("
			" `account_id` int unsigned NOT NULL,"
			" `sozinho` tinyint unsigned NOT NULL DEFAULT 0,"
			" PRIMARY KEY (`account_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		{ 54, "Armário: visual novo até ser visto", {   // o que já estava registrado entra como visto
			"ALTER TABLE `midgard_armario_visual` ADD COLUMN `novo` tinyint unsigned NOT NULL DEFAULT 0 AFTER `item_id`",
		} },
		{ 55, "Ferreiro: peças e sets", {   // ferreiro.hpp; nome, texto, grupo e vars em encodeURIComponent
			"CREATE TABLE IF NOT EXISTS `midgard_ferreiro_item` ("
			" `item_id` int unsigned NOT NULL,"
			" `faixa` tinyint unsigned NOT NULL,"
			" `ativo` tinyint unsigned NOT NULL DEFAULT 1,"
			" `so` tinyint unsigned NOT NULL DEFAULT 0,"
			" `dung` int unsigned NOT NULL DEFAULT 0,"
			" `grupo` varchar(240) NOT NULL DEFAULT '',"
			" `por` varchar(32) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`item_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_ferreiro_set` ("
			" `id` varchar(24) NOT NULL,"
			" `nome` varchar(240) NOT NULL,"
			" `faixa` tinyint unsigned NOT NULL,"
			" `nivel` smallint unsigned NOT NULL,"
			" `texto` varchar(1000) NOT NULL DEFAULT '',"
			" `vars` text NOT NULL,"
			" `ativo` tinyint unsigned NOT NULL DEFAULT 1,"
			" `ordem` smallint unsigned NOT NULL DEFAULT 0,"
			" `por` varchar(32) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		// Álbum (#1479): 30 combos com carta de MVP. Linhas geradas por docs/album/gerar_combos_mvp.py --sql; depois ficam editáveis pela janela (GM).
		{ 56, "combos do album com carta de MVP", {
			"INSERT IGNORE INTO `midgard_album_combo_def` (`combo_id`, `name`, `need`, `cards`, `bonus`, `script`, `updated_at`) VALUES "
			"(1033,'Passos da Raposa',3,'4131,27081,4159,4290,4100','29:15,6:40','',UTC_TIMESTAMP()),"
			"(1034,'Matilha do Norte',3,'4324,4425,4323,4029,4082,4023,4183','29:10,9:30,18:5','',UTC_TIMESTAMP()),"
			"(1035,'Torre de Thanatos',3,'4399,4391,4392,4393,4394,4395,4396,4397,4398','34:20,0:100','',UTC_TIMESTAMP()),"
			"(1036,'Santuário de Rachel',3,'4408,4409,4410,4411,4412,4413,4414,4355','32:20,16:20','',UTC_TIMESTAMP()),"
			"(1037,'Queda das Valquírias',2,'4407,300013,300014,300008,300009,300010,300011,300012','30:15,26:20','',UTC_TIMESTAMP()),"
			"(1038,'Corte do Rei Goblin',1,'4135,300297,300292,300293,300294,300295,300296','33:25,8:30','',UTC_TIMESTAMP()),"
			"(1039,'Frota Fantasma',3,'4137,4073,4102,4205,4303','36:12,7:30','',UTC_TIMESTAMP()),"
			"(1040,'Faroeste de Rock Ridge',3,'27180,27170,27171,27172,27173,27174,27175,27179','16:40,32:10','',UTC_TIMESTAMP()),"
			"(1041,'Operação Rudus',2,'27319,300281,27307,27309,27311,27313,27315,27317','0:200,18:8','',UTC_TIMESTAMP()),"
			"(1042,'Selva de Ayothaya',3,'4376,4195,4295,4304,4261,4307','17:15,12:25','',UTC_TIMESTAMP()),"
			"(1043,'Nevasca de Jormungandr',1,'300377,300473,300456,300457,300458,300467,300468,300470','17:25,26:10','',UTC_TIMESTAMP()),"
			"(1044,'Caverna de Gelo',3,'4419,27113,4416,4417,4418,4420,4422','37:12,1:100','',UTC_TIMESTAMP()),"
			"(1045,'Espíritos de Dewata',3,'4520,4516,4518,4519,4515,4517,4114','42:-20,11:30','',UTC_TIMESTAMP()),"
			"(1046,'Ruínas de Juperos',3,'4374,4369,4370,4371,4242','35:20,12:20','',UTC_TIMESTAMP()),"
			"(1047,'Olho da Tempestade',3,'4318,4163,4264,4325,4345','31:10,20:15','',UTC_TIMESTAMP()),"
			"(1048,'Raízes de Yggdrasil',3,'4456,4443,4444,4458,4459,4471','31:8,25:40,45:40,19:10','',UTC_TIMESTAMP()),"
			"(1049,'Enxame de Mjolnir',1,'4132,300450,300446,300447,300448,300449','37:20,14:10','',UTC_TIMESTAMP()),"
			"(1050,'Praia de Comodo',3,'4302,4058,4124,4167,4199,4200,4223,4308','19:25,2:10000','',UTC_TIMESTAMP()),"
			"(1051,'Lendas de Port Malaya',3,'4592,4582,4583,4584,4585,4586,4588,4589','38:12,10:30','',UTC_TIMESTAMP()),"
			"(1052,'Fundo do Mar',3,'4525,4534,4521,4522,4523,4524','4:80,5:40,19:10','',UTC_TIMESTAMP()),"
			"(1053,'Experimentos Sombrios',3,'4352,4353,4354,4358,4360,4362,4364,4366,4368','19:15,20:15,14:10','',UTC_TIMESTAMP()),"
			"(1054,'Névoas de Louyang',3,'4372,4373,4328,4202,4231,4265,4272','39:25,20:15','',UTC_TIMESTAMP()),"
			"(1055,'Colmeia Real',3,'4132,4019,4271,4445,4080','40:-20,9:20','',UTC_TIMESTAMP()),"
			"(1056,'Noite de Sangue',3,'4134,27104,4119,4115,4069,4020','43:2000,44:50,0:50','',UTC_TIMESTAMP()),"
			"(1057,'Senhor do Tempo',3,'4625,4626,4627,4628,4629,4630,4631,4632','41:-15,18:8','',UTC_TIMESTAMP()),"
			"(1058,'Folclore de Brasilis',3,'27126,27120,27121,27123','28:15,13:20','',UTC_TIMESTAMP()),"
			"(1059,'Pomar das Pitayas',3,'300107,300106,300122,300123,300124,300125','27:25,13:20','',UTC_TIMESTAMP()),"
			"(1060,'Reflexos Verdadeiros',3,'4678,4684,4685,4686,4687,4688,4689,4690,4691,4692,4693,4694,4695,4696','14:15,26:15','',UTC_TIMESTAMP()),"
			"(1061,'Queda de Glast Heim',1,'4601,4603,27362,27363','14:25,24:40,26:25','',UTC_TIMESTAMP()),"
			"(1062,'Terceira Geração',1,'4671,4672,4673,4674,4675,4676,4677,4678,4679,4680,4681,4682,4683','14:50,30:15,31:15,19:20','',UTC_TIMESTAMP())",
		} },
		{ 57, "Tecelão: visuais, que saem do Ferreiro", {   // tecelao.hpp
			"CREATE TABLE IF NOT EXISTS `midgard_tecelao_visual` ("
			" `item_id` int unsigned NOT NULL,"
			" `raro` tinyint unsigned NOT NULL DEFAULT 0,"
			" `ativo` tinyint unsigned NOT NULL DEFAULT 1,"
			" `por` varchar(32) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`item_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"INSERT IGNORE INTO `midgard_tecelao_visual` (`item_id`, `raro`, `ativo`, `por`, `at`) SELECT `item_id`, `faixa` = 4, `ativo`, `por`, `at` FROM `midgard_ferreiro_item` WHERE `faixa` IN (0, 4)",
			"DELETE FROM `midgard_ferreiro_item` WHERE `faixa` IN (0, 4)",
		} },
		// Álbum (#1490): 14 combos com efeitos que não são atributo. Linhas geradas por docs/album/gerar_combos_efeitos.py --sql.
		{ 58, "combos do album com efeitos", {
			"INSERT IGNORE INTO `midgard_album_combo_def` (`combo_id`, `name`, `need`, `cards`, `bonus`, `script`, `updated_at`) VALUES "
			"(1100,'Areias de Morroc',3,'4121,27321,4101,4056,4248,4076,4036,4088','46:30,26:10','',UTC_TIMESTAMP()),"
			"(1101,'Colecionador de Baús',2,'31023,4205,4387,300278,300016,4654,31018','47:20,13:20','',UTC_TIMESTAMP()),"
			"(1102,'Tesouro de Koschei',3,'27162,27157,27158,27159,27160,27161','48:25,26:10','',UTC_TIMESTAMP()),"
			"(1103,'Baralho Completo',3,'27106,4139,4113,31021,300247','49:20,13:15','',UTC_TIMESTAMP()),"
			"(1104,'Negócio com a Morte',2,'27327,300240,300241,300242,300243,300244,27103','50:10,19:10','',UTC_TIMESTAMP()),"
			"(1105,'Fome do Ninho',2,'27164,27163,27165,27166,27167','51:5,10:20','',UTC_TIMESTAMP()),"
			"(1106,'Rodopio de Charleston',2,'4697,27012,27013,4698,4699','52:1,18:8','',UTC_TIMESTAMP()),"
			"(1107,'Chuva de Fogo',3,'27346,27347,27348,27349,27352,27353','53:30,31:10','',UTC_TIMESTAMP()),"
			"(1108,'O Carrasco',3,'27151,4250,4268,4277,4222,27358,27149','54:50,16:15','',UTC_TIMESTAMP()),"
			"(1109,'Veio de Etel',2,'300007,300006,300005,27290,300004,27288,300003','55:20,36:8','',UTC_TIMESTAMP()),"
			"(1110,'Caldeirão da Bruxa',3,'300145,4048,4306,4153,4273,4668,4669','56:5,11:15,12:15','',UTC_TIMESTAMP()),"
			"(1111,'Ferro-Velho',3,'27305,4467,4341,27017,27018,27019,27015','57:20,4:50','',UTC_TIMESTAMP()),"
			"(1112,'Casco da Tartaruga',2,'27119,27114,27115,27116,27117,27118','61:20,8:20','',UTC_TIMESTAMP()),"
			"(1113,'Eclipse',2,'27265,4266,300245,300441,300223','58:12,59:20,60:10','',UTC_TIMESTAMP())",
		} },
		{ 59, "Ferreiro: quantos do material de dungeon, por peca", {   // ferreiro.cpp, semear_dungeons (#1533)
			"ALTER TABLE `midgard_ferreiro_item` ADD COLUMN IF NOT EXISTS `dungq` smallint unsigned NOT NULL DEFAULT 0 AFTER `dung`",
		} },
		// Editor de NPCs, peças (épico 94, npcpecas.hpp). Número de marca ou missão apagada não volta: quem já a tem a teria na nova.
		{ 60, "Editor de NPCs: marcas, acoes guardadas e missoes", {
			"CREATE TABLE IF NOT EXISTS `midgard_npcedit_marca` ("
			" `id` int unsigned NOT NULL AUTO_INCREMENT,"
			" `nome` varchar(200) NOT NULL,"
			" `conta` tinyint unsigned NOT NULL DEFAULT 0,"
			" `prazo` tinyint unsigned NOT NULL DEFAULT 0,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_npcedit_peca` ("
			" `id` int unsigned NOT NULL AUTO_INCREMENT,"
			" `nome` varchar(200) NOT NULL,"
			" `x` mediumtext NOT NULL,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_npcedit_missao` ("
			" `id` int unsigned NOT NULL AUTO_INCREMENT,"
			" `x` text NOT NULL,"
			" `por` varchar(80) NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`id`)"
			") ENGINE=InnoDB AUTO_INCREMENT=970001 DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		{ 61, "MVPs por abates: contagem, espera e chefe vivo", {   // abates.hpp (#1589); um texto por mapa
			"CREATE TABLE IF NOT EXISTS `midgard_abates` ("
			" `mapa` varchar(24) NOT NULL,"
			" `estado` text NOT NULL,"
			" `at` datetime NOT NULL,"
			" PRIMARY KEY (`mapa`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		{ 62, "Grupo: missoes, tempo por dia, composicoes e lounge", {   // missao.hpp e lounge.hpp (epico 95); principal = conta principal
			"CREATE TABLE IF NOT EXISTS `midgard_missao` ("
			" `id` int unsigned NOT NULL AUTO_INCREMENT,"
			" `principal` int unsigned NOT NULL,"
			" `equipe` varchar(600) NOT NULL,"
			" `nomes` varchar(400) NOT NULL,"
			" `cids` varchar(200) NOT NULL,"
			" `spec` text NOT NULL,"
			" `inicio` bigint NOT NULL,"
			" `fim` bigint NOT NULL,"
			" `motivo` varchar(120) NOT NULL,"
			" `dados` mediumtext NOT NULL,"
			" PRIMARY KEY (`id`), KEY `principal` (`principal`)"
			") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
			"CREATE TABLE IF NOT EXISTS `midgard_missao_tempo` ("
			" `char_id` int unsigned NOT NULL,"
			" `saldo` bigint NOT NULL,"
			" `dia` bigint NOT NULL,"
			" PRIMARY KEY (`char_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_grupo_comp` ("
			" `id` int unsigned NOT NULL AUTO_INCREMENT,"
			" `principal` int unsigned NOT NULL,"
			" `ord` int NOT NULL,"
			" `nome` varchar(60) NOT NULL,"
			" `dados` text NOT NULL,"
			" PRIMARY KEY (`id`), KEY `principal` (`principal`)"
			") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
			"CREATE TABLE IF NOT EXISTS `midgard_lounge` ("
			" `id` int unsigned NOT NULL AUTO_INCREMENT,"
			" `principal` int unsigned NOT NULL,"
			" `map` varchar(16) NOT NULL,"
			" `x` smallint NOT NULL, `y` smallint NOT NULL, `rx` tinyint NOT NULL, `ry` tinyint NOT NULL,"
			" `poses` tinyint NOT NULL, `dir` tinyint NOT NULL,"
			" PRIMARY KEY (`id`), KEY `principal` (`principal`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		{ 63, "Lounge: jeito, humor, relacoes e memoria", {   // prosa.hpp (#1612); principal = conta principal, a e b = char_id
			"CREATE TABLE IF NOT EXISTS `midgard_prosa_pj` ("
			" `char_id` int unsigned NOT NULL,"
			" `principal` int unsigned NOT NULL,"
			" `jeito` tinyint NOT NULL, `humor` smallint NOT NULL, `at` bigint NOT NULL,"
			" `nivel` int NOT NULL, `roupa` bigint NOT NULL,"
			" PRIMARY KEY (`char_id`), KEY `principal` (`principal`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_prosa_par` ("
			" `a` int unsigned NOT NULL, `b` int unsigned NOT NULL,"
			" `principal` int unsigned NOT NULL,"
			" `afeto` smallint NOT NULL, `divida` int NOT NULL, `pa` int NOT NULL, `pb` int NOT NULL, `vezes` int NOT NULL,"
			" PRIMARY KEY (`a`, `b`), KEY `principal` (`principal`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_prosa_fato` ("
			" `id` int unsigned NOT NULL AUTO_INCREMENT,"
			" `principal` int unsigned NOT NULL,"
			" `tipo` varchar(24) NOT NULL,"
			" `a` int unsigned NOT NULL, `b` int unsigned NOT NULL,"
			" `n` bigint NOT NULL, `txt` varchar(120) NOT NULL, `at` bigint NOT NULL, `usos` int NOT NULL,"
			" PRIMARY KEY (`id`), KEY `principal` (`principal`, `at`)"
			") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
			"CREATE TABLE IF NOT EXISTS `midgard_prosa_usada` ("
			" `principal` int unsigned NOT NULL,"
			" `chave` varchar(24) NOT NULL,"
			" `at` bigint NOT NULL,"
			" PRIMARY KEY (`principal`, `chave`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		{ 64, "Dungeons proprias: ranking das vitorias", {   // dungeon_rank.hpp (#1647)
			"CREATE TABLE IF NOT EXISTS `midgard_dungeon_vitoria` ("
			" `id` int unsigned NOT NULL AUTO_INCREMENT,"
			" `dungeon` int NOT NULL, `dif` tinyint NOT NULL, `prova` tinyint NOT NULL, `mao` tinyint NOT NULL, `gente` tinyint NOT NULL,"
			" `ms` int NOT NULL, `dano` bigint NOT NULL, `mortes` int NOT NULL, `maior` bigint NOT NULL, `sofreu` int NOT NULL, `at` bigint NOT NULL,"
			" PRIMARY KEY (`id`), KEY `lugar` (`dungeon`, `dif`, `ms`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
			"CREATE TABLE IF NOT EXISTS `midgard_dungeon_vitoria_pj` ("
			" `vitoria` int unsigned NOT NULL, `char_id` int unsigned NOT NULL,"
			" `nome` varchar(30) NOT NULL, `classe` int NOT NULL, `nivel` int NOT NULL,"
			" `dano` bigint NOT NULL, `mortes` int NOT NULL, `maior` bigint NOT NULL, `sofreu` int NOT NULL, `mvp` tinyint NOT NULL,"
			" PRIMARY KEY (`vitoria`, `char_id`), KEY `char_id` (`char_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
		} },
		{ 65, "Ferreiro: nivel e lingote por peca, Mercado e armas dos sets", {   // ferreiro.hpp (#1700 a #1703)
			"ALTER TABLE `midgard_ferreiro_item` ADD COLUMN IF NOT EXISTS `nivel` tinyint unsigned NOT NULL DEFAULT 0 AFTER `dungq`,"
			" ADD COLUMN IF NOT EXISTS `ling` int unsigned NOT NULL DEFAULT 0 AFTER `nivel`, ADD COLUMN IF NOT EXISTS `merc` tinyint unsigned NOT NULL DEFAULT 0 AFTER `ling`",
			"ALTER TABLE `midgard_ferreiro_set` ADD COLUMN IF NOT EXISTS `armas` text NOT NULL DEFAULT '' AFTER `vars`",
		} },
		{ 66, "Viagem: ultimos lugares da conta", {   // viagem.hpp (#1713); uma linha por mapa, a celula em que voce estava ao sair
			"CREATE TABLE IF NOT EXISTS `midgard_viagem_rastro` ("
			" `account_id` int unsigned NOT NULL,"
			" `map` varchar(16) NOT NULL,"
			" `x` smallint NOT NULL, `y` smallint NOT NULL, `bot` tinyint NOT NULL,"
			" `ord` bigint NOT NULL, `at` datetime NOT NULL,"
			" PRIMARY KEY (`account_id`, `map`), KEY `ord` (`account_id`, `ord`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin",
		} },
		{ 67, "Armario: efeito e pegada", {   // armario.hpp (#1719): 0 = do equipamento, -1 = escondido, >0 = numero do efeito
			"ALTER TABLE `midgard_armario_conjunto` ADD COLUMN IF NOT EXISTS `efeito` int NOT NULL DEFAULT 0 AFTER `capa`, ADD COLUMN IF NOT EXISTS `pegada` int NOT NULL DEFAULT 0 AFTER `efeito`",
			"ALTER TABLE `midgard_armario_char` ADD COLUMN IF NOT EXISTS `efeito` int NOT NULL DEFAULT 0 AFTER `capa`, ADD COLUMN IF NOT EXISTS `pegada` int NOT NULL DEFAULT 0 AFTER `efeito`",
		} },
		{ 68, "Encantador: pecas encantadas e encantamentos guardados", {   // encantador.hpp (#1826)
			"CREATE TABLE IF NOT EXISTS `midgard_encantador_peca` ("
			" `unique_id` bigint unsigned NOT NULL PRIMARY KEY,"
			" `card` int unsigned NOT NULL, `char_id` int unsigned NOT NULL DEFAULT 0, `at` datetime NOT NULL"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
			"CREATE TABLE IF NOT EXISTS `midgard_encantador_guardado` ("
			" `id` int unsigned NOT NULL PRIMARY KEY,"
			" `account_id` int unsigned NOT NULL, `card` int unsigned NOT NULL, `item_id` int unsigned NOT NULL DEFAULT 0,"
			" `origem` tinyint unsigned NOT NULL DEFAULT 0, `spot` tinyint NOT NULL DEFAULT -1, `unique_id` bigint unsigned NOT NULL DEFAULT 0, `at` datetime NOT NULL,"
			" KEY `conta` (`account_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
		} },
		{ 69, "Loja de cash: itens tirados dos pacotes", {   // caixas.hpp (#1855)
			"CREATE TABLE IF NOT EXISTS `midgard_caixas_fora` ("
			" `box` int unsigned NOT NULL, `item_id` int unsigned NOT NULL, `por` varchar(32) NOT NULL DEFAULT '', `at` datetime NOT NULL,"
			" PRIMARY KEY (`box`, `item_id`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
		} },
		{ 70, "Protecoes: historico dos afixos que cairam", {   // item_guard.hpp (#1885)
			"CREATE TABLE IF NOT EXISTS `midgard_afixo_caiu` ("
			" `id` int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,"
			" `account_id` int unsigned NOT NULL, `at` datetime NOT NULL, `affix` varchar(80) NOT NULL,"
			" KEY `conta` (`account_id`, `at`), KEY `at` (`at`)"
			") ENGINE=InnoDB DEFAULT CHARSET=ascii",
		} },
		{ 71, "Protecoes: o que sai das caixas", {   // fonte: 0 = monstro, 1 = caixa ou bau de dungeon (#1885)
			"ALTER TABLE `midgard_afixo_caiu` ADD COLUMN IF NOT EXISTS `fonte` tinyint unsigned NOT NULL DEFAULT 0 AFTER `affix`",
		} },
	};
	return steps;
}

struct s_cfg {
	bool has_int = false, has_str = false;
	int64 value_int = 0;
	std::string value_str;
	uint32 version = 0;
};

bool g_ready = false;
bool g_timer = false;
std::map<std::pair<std::string, std::string>, s_cfg> g_config;
uint32 g_config_version = 0;
std::vector<s_event> g_queue;
uint32 g_opcounter = 0;

struct s_origin {
	uint64 unique_id = 0;
	uint32 nameid = 0;
	const char* origin = "other";
	int32 ref = 0;
	std::string detail;
	uint32 account_id = 0, char_id = 0;
	std::string map, created_at;
};
std::vector<s_origin> g_origins;
const char* g_scope_origin = nullptr;
int32 g_scope_ref = 0;

struct s_save {
	t_tick last = 0;
	bool saved = false;
	int32 timer = INVALID_TIMER;
	std::vector<s_event> events;  ///< esperam o salvamento
};
std::map<uint32, s_save> g_saves;  ///< por personagem
constexpr t_tick SLOW_SAVE = 50;

// ------------------------------------------------------------------ utilidades

bool exec(const char* sql) {
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, sql)) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	return true;
}

std::string esc(const std::string& in) {
	std::string out(in.size() * 2 + 1, '\0');
	size_t n = Sql_EscapeStringLen(mmysql_handle, &out[0], in.c_str(), in.size());
	out.resize(n);
	return out;
}

/// Nomes que vão para o banco: só caracteres seguros e tamanho limitado.
bool valid_name(const std::string& s, size_t max, const char* extra) {
	if (s.empty() || s.size() > max)
		return false;
	for (char c : s) {
		bool ok = (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || std::strchr(extra, c) != nullptr;
		if (!ok)
			return false;
	}
	return true;
}

bool valid_opid(const std::string& s) {
	if (s.empty() || s.size() > 64)
		return false;
	for (char c : s) {
		bool ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')
			|| c == ':' || c == '.' || c == '_' || c == '-';
		if (!ok)
			return false;
	}
	return true;
}

int64 now_ms() {
	using namespace std::chrono;
	return duration_cast<milliseconds>(system_clock::now().time_since_epoch()).count();
}

std::string utc_ms(int64 ms) {
	std::time_t t = static_cast<std::time_t>(ms / 1000);
	std::tm tm{};
#ifdef _WIN32
	gmtime_s(&tm, &t);
#else
	gmtime_r(&t, &tm);
#endif
	char buf[32];
	std::snprintf(buf, sizeof(buf), "%04d-%02d-%02d %02d:%02d:%02d.%03d", tm.tm_year + 1900, tm.tm_mon + 1, tm.tm_mday,
		tm.tm_hour, tm.tm_min, tm.tm_sec, static_cast<int>(ms % 1000));
	return buf;
}

// ------------------------------------------------------------------ schema

/// Lê a versão; false se a consulta falhou (diferente de "ausente", que devolve 0).
bool read_version(const char* module, uint32& out) {
	out = 0;
	if (SQL_ERROR == Sql_Query(mmysql_handle, "SELECT `version` FROM `midgard_schema` WHERE `module` = '%s'", module)) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	if (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* data = nullptr;
		Sql_GetData(mmysql_handle, 0, &data, nullptr);
		if (data != nullptr)
			out = static_cast<uint32>(std::strtoul(data, nullptr, 10));
	}
	Sql_FreeResult(mmysql_handle);
	return true;
}

bool write_version(const char* module, uint32 version) {
	if (SQL_ERROR == Sql_Query(mmysql_handle,
			"INSERT INTO `midgard_schema` (`module`, `version`, `applied_at`) VALUES ('%s', %u, UTC_TIMESTAMP())"
			" ON DUPLICATE KEY UPDATE `version` = VALUES(`version`), `applied_at` = VALUES(`applied_at`)",
			module, version)) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	return true;
}

/// Aplica os passos pendentes. Devolve a versão final em `version`.
bool migrate(const char* module, const std::vector<s_step>& steps, uint32& version) {
	if (!read_version(module, version))
		return false;
	const uint32 latest = steps.empty() ? 0 : steps.back().version;
	if (version > latest) {
		ShowError("Midgard: o banco tem o schema '%s' v%u, mais novo que o deste map-server (v%u). Midgard desligado.\n",
			module, version, latest);
		return false;
	}
	for (const s_step& step : steps) {
		if (step.version <= version)
			continue;
		ShowStatus("Midgard: aplicando schema '%s' v%u (%s)...\n", module, step.version, step.summary);
		for (const char* statement : step.statements) {
			if (!exec(statement)) {
				ShowError("Midgard: falha no schema '%s' v%u; fica em v%u. Midgard desligado.\n", module, step.version, version);
				return false;
			}
		}
		if (!write_version(module, step.version))
			return false;
		version = step.version;
	}
	return true;
}

// ------------------------------------------------------------------ eventos

bool valid_event(const s_event& e) {
	return valid_opid(e.operation_id) && valid_name(e.event_type, 48, ".")
		&& valid_name(e.source, 32, ".:") && e.map.size() <= 16;
}

/// INSERT de um ou mais eventos. ON DUPLICATE KEY (e não INSERT IGNORE): o IGNORE também
/// engoliria a violação do CHECK de JSON. Devolve linhas novas, ou -1 em erro.
int64 insert_events(const s_event* events, size_t count) {
	if (count == 0)
		return 0;
	std::string sql = "INSERT INTO `midgard_event` (`operation_id`, `event_type`, `source`, `account_id`, `char_id`,"
		" `map`, `config_version`, `created_at`, `payload`) VALUES ";
	for (size_t i = 0; i < count; ++i) {
		const s_event& e = events[i];
		if (i)
			sql += ",";
		sql += "('" + e.operation_id + "','" + e.event_type + "','" + e.source + "',"
			+ std::to_string(e.account_id) + "," + std::to_string(e.char_id) + ",'" + esc(e.map) + "',"
			+ std::to_string(g_config_version) + ",'" + e.created_at + "',"
			+ (e.payload.empty() ? std::string("NULL") : "'" + esc(e.payload) + "'") + ")";
	}
	sql += " ON DUPLICATE KEY UPDATE `event_id` = `event_id`";
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, sql.c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return -1;
	}
	return static_cast<int64>(Sql_NumRowsAffected(mmysql_handle));
}

/// O nascimento mais recente vence: se o servidor cair antes de salvar o personagem, o contador
/// de ids volta atrás e o mesmo unique_id nasce de novo em outro item.
void flush_origins() {
	if (!g_ready || g_origins.empty())
		return;
	std::string sql = "INSERT INTO `midgard_item_origin` (`unique_id`, `nameid`, `origin`, `origin_ref`, `detail`,"
		" `account_id`, `char_id`, `map`, `created_at`) VALUES ";
	for (size_t i = 0; i < g_origins.size(); ++i) {
		const s_origin& o = g_origins[i];
		sql += (i ? ",(" : "(") + std::to_string(o.unique_id) + "," + std::to_string(o.nameid) + ",'" + o.origin + "',"
			+ std::to_string(o.ref) + ",'" + esc(o.detail) + "'," + std::to_string(o.account_id) + ","
			+ std::to_string(o.char_id) + ",'" + esc(o.map) + "','" + o.created_at + "')";
	}
	sql += " ON DUPLICATE KEY UPDATE `nameid` = VALUES(`nameid`), `origin` = VALUES(`origin`), `origin_ref` = VALUES(`origin_ref`),"
		" `detail` = VALUES(`detail`), `account_id` = VALUES(`account_id`), `char_id` = VALUES(`char_id`), `map` = VALUES(`map`),"
		" `event_id` = NULL, `created_at` = VALUES(`created_at`)";
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, sql.c_str())) {
		Sql_ShowDebug(mmysql_handle);
		ShowError("Midgard: %u origem(ns) de item não gravada(s).\n", static_cast<uint32>(g_origins.size()));
	}
	g_origins.clear();
}

TIMER_FUNC(flush_timer) {
	flush_events();
	flush_origins();
	return 0;
}

// ------------------------------------------------------------------ configuração

bool load_config() {
	std::map<std::pair<std::string, std::string>, s_cfg> fresh;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `module`, `cfg_key`, `value_int`, `version`, `value_str` FROM `midgard_config`")) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[5] = {};
		for (size_t i = 0; i < 5; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		s_cfg c;
		c.has_int = d[2] != nullptr;
		c.has_str = d[4] != nullptr;
		c.value_str = d[4] ? d[4] : "";
		c.value_int = d[2] ? std::strtoll(d[2], nullptr, 10) : 0;
		c.version = d[3] ? static_cast<uint32>(std::strtoul(d[3], nullptr, 10)) : 0;
		fresh[{ d[0] ? d[0] : "", d[1] ? d[1] : "" }] = c;
	}
	Sql_FreeResult(mmysql_handle);
	uint32 version = 0;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT COALESCE(MAX(`id`), 0) FROM `midgard_config_history`")) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	if (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d = nullptr;
		Sql_GetData(mmysql_handle, 0, &d, nullptr);
		version = d ? static_cast<uint32>(std::strtoul(d, nullptr, 10)) : 0;
	}
	Sql_FreeResult(mmysql_handle);
	g_config.swap(fresh);
	g_config_version = version;
	observatory_config();
	grupo_exp_limite();   // #1737
	return true;
}

}  // namespace

// ------------------------------------------------------------------ gravação após operação de valor

namespace {

/// sd nulo = o jogador saiu; o rAthena já salvou tudo na saída.
void run_save(map_session_data* sd, s_save& s) {
	if (sd != nullptr && config_int(CORE, "save_ms", 2000) > 0) {
		const t_tick start = gettick_nocache();
		chrif_save(sd, CSAVE_NORMAL | CSAVE_INVENTORY);
		const t_tick ms = DIFF_TICK(gettick_nocache(), start);
		if (ms > SLOW_SAVE)
			ShowWarning("Midgard: salvar o personagem %u levou %d ms.\n", sd->status.char_id, static_cast<int32>(ms));
	}
	s.last = gettick();
	s.saved = true;
	for (s_event& e : s.events) {
		if (!e.after_sql.empty())
			exec(e.after_sql.c_str());
		for (const std::string& q : e.more_sql)
			exec(q.c_str());
		if (record_event(e) != EVENT_WRITTEN)
			ShowError("Midgard: evento %s não gravado: %s\n", e.operation_id.c_str(), e.payload.c_str());
	}
	s.events.clear();
}

TIMER_FUNC(save_timer) {
	const auto it = g_saves.find(static_cast<uint32>(id));
	if (it != g_saves.end() && it->second.timer == tid) {
		it->second.timer = INVALID_TIMER;
		run_save(map_charid2sd(it->first), it->second);
	}
	return 0;
}

}  // namespace

void value_save(map_session_data* sd, s_event event) {
	if (sd == nullptr)
		return;
	s_save& s = g_saves[sd->status.char_id];
	s.events.push_back(std::move(event));
	if (s.timer != INVALID_TIMER)
		return;
	const t_tick every = std::min<int64>(60000, config_int(CORE, "save_ms", 2000));
	const t_tick wait = s.saved ? every - DIFF_TICK(gettick(), s.last) : 0;
	if (wait > 0)
		s.timer = add_timer(gettick() + wait, save_timer, static_cast<int32>(sd->status.char_id), 0);
	else
		run_save(sd, s);
}

// ------------------------------------------------------------------ ciclo de vida

void init() {
	g_ready = false;
	if (!exec(SCHEMA_TABLE)) {
		ShowError("Midgard: não consegui criar `midgard_schema`. Midgard desligado.\n");
		return;
	}
	uint32 version = 0;
	if (!migrate(CORE, core_steps(), version))
		return;
	if (!load_config()) {
		ShowError("Midgard: não consegui ler `midgard_config`. Midgard desligado.\n");
		return;
	}
	conta_principal(0);  // contas ligadas do grupo (#787): antes dos módulos, que agrupam dados pela conta principal
	bestiary_init();
	legacy_init();
	arsenal_init();
	album_init();
	bossnia_init();
	treino_init();
	motor_init();  // dungeons próprias (#1415)
	dpsmeter_init();
	abates_init();  // MVPs por abates (#1589): lê o banco; só trabalha depois do abates_api("liga") do NPC
	loot_init();
	lootf_init();
	skill_builds_init();
	item_guard_init();
	if (!g_timer) {
		add_timer_func_list(flush_timer, "midgard_flush_timer");
		add_timer_func_list(save_timer, "midgard_save_timer");
		add_timer_interval(gettick() + FLUSH_INTERVAL, flush_timer, 0, 0, FLUSH_INTERVAL);
		g_timer = true;
	}
	g_ready = true;
	observatory_init();
	caixas_init();  // depois do g_ready: semeia as listas gravando config (set_config exige o núcleo pronto)
	itemedit_init();  // Editor de itens (#928): depois do g_ready; aplica o View editado
	mobedit_init();  // Drops editados (#942): depois dos itens criados
	mapmobs_init();  // Monstros do mapa (#1055): depois dos criados no editor
	npcedit_init();  // Editor de NPCs (#1204): depois dos monstros criados, que servem de desenho
	alquimia_init();  // receitas do admin (#1189): depois dos itens criados no editor
	cozinha_init();  // Cozinha (épico 81): idem
	ferreiro_init();  // Ferreiro (épico 88): depois das caixas, de onde tira peças, e do Editor de NPCs, onde põe o ferreiro
	tecelao_init();  // Tecelão (épico 91): depois do Editor de NPCs, onde põe o tecelão, e do de itens
	encantador_init();  // Encantador (#1826): depois do Editor de NPCs, onde põe o encantador
	banco_init();  // Banco de itens (épico 82): lê os scripts de NPC num thread
	missao_init();  // Missões, composições e lounge do Grupo (épico 95): só lê o banco
	lounge_init();
	prosa_init();  // conversas do lounge (#1612)
	armario_init();  // Armário de visuais (épico 69): só lê o banco
	mercado_init();  // Mercado Central (#720): depois dos dois editores, que mudam a oferta (#1072)
	size_t on = 0;
	for (const auto& [key, cfg] : g_config)
		if (key.second == "enabled" && cfg.has_int && cfg.value_int != 0)
			++on;
	ShowStatus("Midgard: schema '%s' v%u pronto; config v%u; %u módulo(s) ligado(s).\n",
		CORE, version, g_config_version, static_cast<uint32>(on));
}

void final() {
	if (g_ready) {
		for (auto& [chr, s] : g_saves)  // os jogadores já saíram (e foram salvos)
			run_save(nullptr, s);
		flush_events();
		flush_origins();
		observatory_final();
	}
	g_saves.clear();
	recycling_final();
	forge_final();
	alquimia_final();
	cozinha_final();
	ferreiro_final();
	tecelao_final();
	encantador_final();
	bestiary_final();
	legacy_final();
	arsenal_final();
	album_final();
	bossnia_final();
	treino_final();
	motor_final();
	dpsmeter_final();
	abates_final();
	loot_final();
	lootf_final();
	caixa_final();
	caixas_final();
	mercado_final();
	missao_final();
	armario_final();
	banco_final();
	tudo_final();
	itemedit_final();
	mapmobs_final();
	npcedit_final();
	mobedit_final();
	item_guard_final();
	g_queue.clear();
	g_origins.clear();
	g_ready = false;
}

bool ready() {
	return g_ready;
}

uint32 schema_version(const char* module) {
	uint32 version = 0;
	read_version(module, version);
	return version;
}

// ------------------------------------------------------------------ configuração (API)

bool enabled(const char* module) {
	return g_ready && config_int(module, "enabled", 0) != 0;
}

int64 config_int(const char* module, const char* key, int64 fallback) {
	auto it = g_config.find({ module ? module : "", key ? key : "" });
	if (it == g_config.end() || !it->second.has_int)
		return fallback;
	return it->second.value_int;
}

std::string config_str(const char* module, const char* key, const std::string& fallback) {
	auto it = g_config.find({ module ? module : "", key ? key : "" });
	return it == g_config.end() || !it->second.has_str ? fallback : it->second.value_str;
}

uint32 config_version() {
	return g_config_version;
}

bool reload_config() {
	return g_ready && load_config();
}

/// Grava valor inteiro (text == nullptr) ou texto (até 1024 letras).
bool set_config(const char* module, const char* key, int64 value, const std::string* text, const char* by) {
	if (!g_ready)
		return false;
	std::string m = module ? module : "", k = key ? key : "", who = by ? by : "";
	if (!valid_name(m, 32, "") || !valid_name(k, 64, "."))
		return false;
	if (who.size() > 32)
		who.resize(32);
	if (text != nullptr && text->size() > 1024)
		return false;
	const std::string now = utc_ms(now_ms());
	if (!exec("START TRANSACTION"))
		return false;
	bool ok = SQL_SUCCESS == Sql_Query(mmysql_handle,
			"INSERT INTO `midgard_config` (`module`, `cfg_key`, `value_int`, `value_str`, `version`, `updated_at`, `updated_by`)"
			" VALUES ('%s', '%s', %s, %s, 1, '%s', '%s')"
			" ON DUPLICATE KEY UPDATE `value_int` = VALUES(`value_int`), `value_str` = VALUES(`value_str`), `version` = `version` + 1,"
			" `updated_at` = VALUES(`updated_at`), `updated_by` = VALUES(`updated_by`)",
			m.c_str(), k.c_str(), text ? "NULL" : std::to_string(value).c_str(), text ? ("'" + esc(*text) + "'").c_str() : "NULL", now.c_str(), esc(who).c_str())
		&& SQL_SUCCESS == Sql_Query(mmysql_handle,
			"INSERT INTO `midgard_config_history` (`module`, `cfg_key`, `version`, `value_int`, `value_str`, `changed_at`, `changed_by`)"
			" SELECT `module`, `cfg_key`, `version`, `value_int`, `value_str`, `updated_at`, `updated_by`"
			" FROM `midgard_config` WHERE `module` = '%s' AND `cfg_key` = '%s'",
			m.c_str(), k.c_str());
	if (!ok) {
		Sql_ShowDebug(mmysql_handle);
		exec("ROLLBACK");
		return false;
	}
	if (!exec("COMMIT")) {
		exec("ROLLBACK");
		return false;
	}
	return load_config();
}

bool set_config_int(const char* module, const char* key, int64 value, const char* by) {
	return set_config(module, key, value, nullptr, by);
}

bool set_config_str(const char* module, const char* key, const std::string& value, const char* by) {
	return set_config(module, key, 0, &value, by);
}

// ------------------------------------------------------------------ eventos (API)

void fill_actor(s_event& event, map_session_data* sd) {
	if (sd == nullptr)
		return;
	event.account_id = conta_de(*sd);  // contas ligadas (#797): eventos e Observatório pela conta principal
	event.char_id = sd->status.char_id;
	const char* name = map_mapid2mapname(sd->m);
	event.map = name ? name : "";
	if (event.map.size() > 16)
		event.map.resize(16);
}

std::string new_operation_id(const char* prefix, uint32 char_id) {
	std::string p = prefix ? prefix : "op";
	if (p.empty() || p.size() > 16 || !valid_opid(p))
		p = "op";
	return p + ":" + std::to_string(char_id) + ":" + std::to_string(now_ms()) + ":" + std::to_string(++g_opcounter);
}

e_event_result record_event(s_event event) {
	if (!g_ready || !valid_event(event))
		return EVENT_ERROR;
	event.created_at = utc_ms(now_ms());
	int64 n = insert_events(&event, 1);
	if (n < 0) {
		ShowError("Midgard: evento '%s' (%s) não gravado.\n", event.event_type.c_str(), event.operation_id.c_str());
		return EVENT_ERROR;
	}
	return n > 0 ? EVENT_WRITTEN : EVENT_DUPLICATE;
}

bool queue_event(s_event event) {
	if (!g_ready || !valid_event(event))
		return false;
	if (g_queue.size() >= QUEUE_LIMIT) {
		ShowWarning("Midgard: fila de eventos cheia (%u); '%s' descartado.\n", static_cast<uint32>(QUEUE_LIMIT), event.event_type.c_str());
		return false;
	}
	event.created_at = utc_ms(now_ms());
	g_queue.push_back(std::move(event));
	if (g_queue.size() >= FLUSH_AT)
		flush_events();
	return true;
}

size_t flush_events() {
	if (!g_ready || g_queue.empty())
		return 0;
	// Em lote de 200 por INSERT. Se um lote falhar (ex.: JSON inválido), tenta um a um para
	// não perder os bons; o ruim é registrado no log e descartado.
	size_t written = 0;
	constexpr size_t BATCH = 200;
	for (size_t i = 0; i < g_queue.size(); i += BATCH) {
		size_t count = std::min(BATCH, g_queue.size() - i);
		int64 n = insert_events(&g_queue[i], count);
		if (n >= 0) {
			written += static_cast<size_t>(n);
			continue;
		}
		for (size_t j = i; j < i + count; ++j) {
			int64 one = insert_events(&g_queue[j], 1);
			if (one > 0)
				written += static_cast<size_t>(one);
			else if (one < 0)
				ShowError("Midgard: evento '%s' (%s) descartado da fila.\n", g_queue[j].event_type.c_str(), g_queue[j].operation_id.c_str());
		}
	}
	g_queue.clear();
	return written;
}

// ------------------------------------------------------------------ identidade de item

std::string item_uid(map_session_data* sd, int32 idx) {
	if (sd == nullptr || idx < 0 || idx >= MAX_INVENTORY)
		return "";
	item& it = sd->inventory.u.items_inventory[idx];
	const item_data* id = sd->inventory_data[idx];
	if (it.nameid == 0 || it.amount <= 0 || id == nullptr)
		return "";
	if (it.unique_id == 0 && !itemdb_isstackable2(id))
		it.unique_id = pc_generate_unique_id(sd);
	return std::to_string(static_cast<unsigned long long>(it.unique_id));
}

bool can_reequip(map_session_data* sd, int32 idx) {
	return sd->inventory.u.items_inventory[idx].equip == 0 || (DIFF_TICK(sd->canequip_tick, gettick()) <= 0 && pc_isequip(sd, idx) == ITEM_EQUIP_ACK_OK
		&& (sd->sc.empty() || (!sd->sc.cant.equip && sd->sc.getSCE(SC_PYROCLASTIC) == nullptr)));
}

void item_touched(uint64 uid) {
	if (g_ready && uid != 0)
		exec(("INSERT IGNORE INTO `midgard_item_touched` VALUES (" + std::to_string(uid) + ", UTC_TIMESTAMP())").c_str());
}

bool quiet_command(const char* message) {
	// Só as pontes das janelas (transporte @@reply). @midgard, @bot e os do population engine são digitados: ficam no log.
	static const char* const QUIET[] = { "botui", "autosell", "autostore", "obsui", "recui", "cardui", "forgeui", "bestui",
		"legui", "arsui", "compui", "statui", "questui", "albui", "vendaui", "caixa", "bossui", "cdata", "guardui", "atlasui", "treinoui", "dpsui", "skillui", "classeui", "caixasui", "lootui", "ponteui", "grupoui", "lootfui", "itemedui", "mobedui", "mapmobui", "npcedui", "alqui", "cozui", "armui", "bancoui", "dungui", "ferui", "tecui", "encui", "abatesui", "tudoui", "viagui" };
	if (message == nullptr || (message[0] != '@' && message[0] != '#'))
		return false;
	const char* name = message + 1;
	size_t len = 0;
	while (name[len] != '\0' && name[len] != ' ')
		++len;
	for (const char* q : QUIET)
		if (std::strlen(q) == len && std::strncmp(name, q, len) == 0)
			return true;
	return false;
}

int32 item_index_by_uid(map_session_data* sd, uint64 uid) {
	if (sd == nullptr || uid == 0)
		return -1;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		if (it.nameid != 0 && it.amount > 0 && it.unique_id == uid)
			return i;
	}
	return -1;
}

// ------------------------------------------------------------------ proveniência

origin_scope::origin_scope(const char* origin, int32 ref) : prev_origin_(g_scope_origin), prev_ref_(g_scope_ref) {
	g_scope_origin = origin;
	g_scope_ref = ref;
}

origin_scope::~origin_scope() {
	g_scope_origin = prev_origin_;
	g_scope_ref = prev_ref_;
}

static struct {
	uint64 uid = 0;
	uint32 nameid = 0;
	t_tick tick = 0;
} g_inherit;

void item_inherit(uint64 uid, uint32 nameid) {
	g_inherit.uid = uid;
	g_inherit.nameid = nameid;
	g_inherit.tick = gettick();
}

void item_born(map_session_data* sd, int32 idx, uint32 log_type) {
	if (g_inherit.uid != 0 && sd != nullptr && idx >= 0 && idx < MAX_INVENTORY) {
		const item& it = sd->inventory.u.items_inventory[idx];
		const std::string old = std::to_string(g_inherit.uid), fresh = std::to_string(it.unique_id);
		const bool same = g_inherit.tick == gettick() && g_inherit.nameid == it.nameid && it.unique_id != 0;
		const uint64 g_inherit_old = g_inherit.uid;
		g_inherit.uid = 0;
		if (same && g_ready && enabled("origin")) {
			flush_origins();
			// Sem linha antiga, o item segue como origem desconhecida, como era.
			exec(("INSERT IGNORE INTO `midgard_item_origin` (`unique_id`, `nameid`, `origin`, `origin_ref`, `detail`, `account_id`, `char_id`, `map`, `event_id`, `created_at`) SELECT " + fresh
				+ ", `nameid`, `origin`, `origin_ref`, `detail`, `account_id`, `char_id`, `map`, `event_id`, `created_at` FROM `midgard_item_origin` WHERE `unique_id` = " + old).c_str());
			exec(("INSERT IGNORE INTO `midgard_item_touched` SELECT " + fresh + ", UTC_TIMESTAMP() FROM `midgard_item_touched` WHERE `unique_id` = " + old).c_str());
			item_kafra_inherit(g_inherit_old, it.unique_id);
			encantador_inherit(g_inherit_old, it.unique_id);
			return;
		}
	}
	// Arsenal: só o que veio de monstro ("ground" = item que alguém largou).
	if (sd != nullptr && idx >= 0 && idx < MAX_INVENTORY && g_scope_origin != nullptr && std::strcmp(g_scope_origin, "ground"))
		arsenal_found(*sd, sd->inventory.u.items_inventory[idx].nameid);
	if (sd == nullptr || idx < 0 || idx >= MAX_INVENTORY || !enabled("origin") || population_engine_is_population_pc(sd->id))
		return;
	s_origin o;
	switch (log_type) {
		case LOG_TYPE_PICKDROP_PLAYER:
			if (g_scope_origin != nullptr) {
				o.origin = g_scope_origin;
				o.ref = g_scope_ref;
			}
			break;
		case LOG_TYPE_NPC:     o.origin = "npc_shop"; break;
		case LOG_TYPE_CASH:    o.origin = "cash_shop"; break;
		case LOG_TYPE_COMMAND: o.origin = "gm"; break;
		case LOG_TYPE_QUEST:   o.origin = "quest"; break;
		case LOG_TYPE_PRODUCE: o.origin = "craft"; break;
		case LOG_TYPE_BARTER:  o.origin = "barter"; break;
		case LOG_TYPE_MAIL:    o.origin = "mail"; break;
		case LOG_TYPE_VENDING: o.origin = "vendor_bot"; break;
		case LOG_TYPE_SCRIPT:
			o.origin = "script";
			if (sd->st != nullptr && fake_nd != nullptr && sd->st->oid == fake_nd->id) {
				o.ref = static_cast<int32>(sd->itemid);
				o.detail = "item";
			} else if (sd->st != nullptr) {
				npc_data* nd = map_id2nd(sd->st->oid);
				if (nd != nullptr)
					o.detail = nd->exname;
				// Loot que os companions acharam (bolsa do grupo) e drop com afixo são de monstro; o resto do CompanionLife é troca de equipamento.
				if (o.detail == "CompanionLife" && pc_readreg(sd, reference_uid(add_str("@mg_loot"), 0)) != 0)
					o.detail = "CompanionLoot";
				if (o.detail == "CompanionLoot" || o.detail == "AffixForge_Drops")
					arsenal_found(*sd, sd->inventory.u.items_inventory[idx].nameid);
			}
			break;
		// Transferência de item legado sem id: a origem continua desconhecida.
		case LOG_TYPE_NONE:
		case LOG_TYPE_TRADE:
		case LOG_TYPE_STORAGE:
		case LOG_TYPE_GSTORAGE:
		case LOG_TYPE_AUCTION:
		case LOG_TYPE_BUYING_STORE:
			return;
		default:
			break;
	}
	for (char& c : o.detail)
		if (c < 0x20 || c > 0x7e)
			c = '?';
	if (o.detail.size() > 64)
		o.detail.resize(64);
	const item& it = sd->inventory.u.items_inventory[idx];
	s_event actor;
	fill_actor(actor, sd);
	o.unique_id = it.unique_id;
	o.nameid = it.nameid;
	o.account_id = actor.account_id;
	o.char_id = actor.char_id;
	o.map = actor.map;
	o.created_at = utc_ms(now_ms());
	g_origins.push_back(std::move(o));
	if (g_origins.size() >= FLUSH_AT)
		flush_origins();
}

void flush_item_origins() {
	flush_origins();
}

const char* current_origin_scope() {
	return g_scope_origin;
}

int32 current_origin_ref() {
	return g_scope_ref;
}

// ------------------------------------------------------------------ @midgard

int32 atcommand(const int32 fd, map_session_data* sd, const char* message) {
	char cmd[16] = "", a[64] = "", b[64] = "";
	long long v = 0;
	int n = message ? std::sscanf(message, "%15s %63s %63s %lld", cmd, a, b, &v) : 0;
	char out[256];
	const std::string who = sd ? std::string("gm:") + std::to_string(sd->status.char_id) : "gm";

	if (n < 1 || !std::strcmp(cmd, "status")) {
		std::snprintf(out, sizeof(out), "Midgard: %s | schema core v%u | config v%u | fila %u evento(s)",
			g_ready ? "pronto" : "DESLIGADO", g_ready ? schema_version(CORE) : 0, g_config_version, static_cast<uint32>(g_queue.size()));
		clif_displaymessage(fd, out);
		for (const auto& [key, cfg] : g_config) {
			if (key.second != "enabled")
				continue;
			std::snprintf(out, sizeof(out), "  %s: %s (v%u)", key.first.c_str(), cfg.value_int ? "ligado" : "desligado", cfg.version);
			clif_displaymessage(fd, out);
		}
		if (n < 1)
			clif_displaymessage(fd, "Uso: @midgard status | reload | flush | get <módulo> <chave> | set <módulo> <chave> <inteiro> | enable <módulo> | disable <módulo>");
		return 0;
	}
	if (!g_ready) {
		clif_displaymessage(fd, "Midgard desligado: veja o log do map-server.");
		return -1;
	}
	if (midgard_selftest != nullptr && !std::strcmp(cmd, "selftest")) {
		midgard_selftest();
		return 0;
	}
	if (!std::strcmp(cmd, "reload")) {
		bool ok = reload_config();
		std::snprintf(out, sizeof(out), ok ? "Midgard: configuração recarregada (v%u)." : "Midgard: falha ao recarregar (v%u mantida).", g_config_version);
		clif_displaymessage(fd, out);
		return ok ? 0 : -1;
	}
	if (!std::strcmp(cmd, "flush")) {
		size_t w = flush_events();
		flush_origins();
		observatory_flush();
		std::snprintf(out, sizeof(out), "Midgard: %u evento(s) novo(s) gravado(s).", static_cast<uint32>(w));
		clif_displaymessage(fd, out);
		return 0;
	}
	if (!std::strcmp(cmd, "get") && n >= 3) {
		std::snprintf(out, sizeof(out), "%s.%s = %lld", a, b, static_cast<long long>(config_int(a, b, 0)));
		clif_displaymessage(fd, out);
		return 0;
	}
	bool set = !std::strcmp(cmd, "set") && n >= 4;
	bool en = !std::strcmp(cmd, "enable") && n >= 2;
	bool dis = !std::strcmp(cmd, "disable") && n >= 2;
	if (set || en || dis) {
		const char* key = set ? b : "enabled";
		if (en && std::strcmp(a, "origin") && std::strcmp(a, "observatory") && std::strcmp(a, "recycling") && std::strcmp(a, "cards") && std::strcmp(a, "refine") && std::strcmp(a, "bestiary") && std::strcmp(a, "legacy") && std::strcmp(a, "arsenal") && std::strcmp(a, "album") && std::strcmp(a, "teste")) {
			clif_displaymessage(fd, "Midgard: módulo desconhecido. Módulos: origin, observatory, recycling, cards, refine.");
			return -1;
		}
		int64 value = set ? static_cast<int64>(v) : (en ? 1 : 0);
		if (!set_config_int(a, key, value, who.c_str())) {
			clif_displaymessage(fd, "Midgard: não gravado (nome inválido ou erro no banco; veja o log).");
			return -1;
		}
		std::snprintf(out, sizeof(out), "Midgard: %s.%s = %lld (config v%u).", a, key, static_cast<long long>(value), g_config_version);
		clif_displaymessage(fd, out);
		return 0;
	}
	clif_displaymessage(fd, "Uso: @midgard status | reload | flush | get <módulo> <chave> | set <módulo> <chave> <inteiro> | enable <módulo> | disable <módulo>");
	return -1;
}

}  // namespace midgard
