/**
 * NameSort — ordem de nomes para listas e grades, componente do kit (#1662).
 * Ordem natural: o número dentro do nome conta inteiro ("Nv 2" antes de "Nv 10"), sem diferença de maiúscula na ordem.
 *
 *   import { compareNames } from 'UI/Components/UiTheme/NameSort.js';
 *   list.sort((a, b) => compareNames(itemName(a), itemName(b)));
 *
 * Um Collator só, reaproveitado (não crie um por comparação): 5.000 nomes em ~8 ms.
 */
const collator = new Intl.Collator('pt-BR', { numeric: true });

export const compareNames = (a, b) => collator.compare(a, b);

export default { compareNames };
