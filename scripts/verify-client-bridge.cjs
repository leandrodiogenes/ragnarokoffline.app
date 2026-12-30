#!/usr/bin/env node
// Run after scripts/mochila/apply.py and before compiling the patched client.
const fs = require('node:fs');

const file = process.argv[2];
if (!file) {
    console.error('Uso: node scripts/verify-client-bridge.cjs <ExtensionBridge.mjs>');
    process.exit(2);
}

const source = fs.readFileSync(file, 'utf8');
const transports = [
    'BountyWindow', 'WarehouseManager', 'CacadasWindow', 'AffixWorkshop', 'MercadoStreet',
    'MercadoWindow', 'AutoSellWindow', 'AutoStoreWindow', 'SeloWindow', 'BotWindow',
    'ObservatorioWindow', 'ReciclagemWindow', 'CartasWindow', 'ForjaWindow', 'GuiaQuestsWindow', 'AlbumWindow', 'BossniaWindow', 'MapaMonstrosWindow', 'NpcEditorWindow', 'ViagemWindow',
];
const events = [
    ['bountyui', 'BountyWindow'], ['cacadas', 'CacadasWindow'],
    ['affixworkshop', 'AffixWorkshop'], ['mercado', 'MercadoStreet'],
    ['mercado', 'MercadoWindow'], ['selo', 'SeloWindow'], ['botui', 'BotWindow'], ['alvo', 'AlvoWidget'], ['quests', 'GuiaQuestsWindow'],
];
const missing = [];

for (const name of transports) {
    if (!source.includes(`component('${name}')?.setTransport?.(`)) {
        missing.push(`${name}.setTransport`);
    }
}
for (const [command, name] of events) {
    if (!source.includes(`command === '${command}'`) ||
        !source.includes(`component('${name}')?.serverEvent?.(text)`)) {
        missing.push(`${command} -> ${name}.serverEvent`);
    }
}
if (!source.includes('__janelaHub?.serverEvent?.(text)')) {
    missing.push('janela -> JanelaHub.serverEvent');
}
if (!source.includes("from './EscapeRouter.mjs'")) {
    missing.push('EscapeRouter');
}
if (!source.includes("from './StorageShortcut.mjs'") ||
    !source.includes('installStorageShortcut({')) {
    missing.push('StorageShortcut');
}
if (!source.includes("from './HotkeyControl.mjs'") ||
    !source.includes('installHotkeyCapture();')) {
    missing.push('HotkeyControl');
}

if (missing.length) {
    console.error(`ExtensionBridge incompleto: ${missing.join(', ')}`);
    console.error('Aplique scripts/mochila/apply.py depois de patch-client.sh antes de compilar.');
    process.exit(1);
}
console.log('ExtensionBridge: transportes e eventos conferidos.');
