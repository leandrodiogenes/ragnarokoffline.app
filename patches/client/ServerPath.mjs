/**
 * The map server's own walk search (rAthena path_search, src/map/path.cpp), cell for cell: same 32x32 window, neighbour
 * order, costs and heap (BHEAP_PUSH2 / POP2 / UPDATE in common/db.hpp), so the ties break alike and the actor walks on
 * screen the very cells it walks on the server (#1367). Keep it in step with path.cpp; scripts/test-pathfinding.mjs checks it.
 */
const SIZE = 32, MASK = SIZE * SIZE - 1, STRAIGHT = 10, DIAGONAL = 14;
const N = 1, W = 2, S = 4, E = 8;
const nx = new Int16Array(SIZE * SIZE), ny = new Int16Array(SIZE * SIZE), cost = new Int16Array(SIZE * SIZE);
const total = new Int16Array(SIZE * SIZE), parent = new Int16Array(SIZE * SIZE), closed = new Uint8Array(SIZE * SIZE);
const heap = new Int16Array(SIZE * SIZE + 8);
let length = 0, goalX = 0, goalY = 0;

function siftDown(start, i) {
	while (i > start) {
		const up = (i - 1) >> 1;
		if (total[heap[up]] <= total[heap[i]]) break;
		const t = heap[up]; heap[up] = heap[i]; heap[i] = t;
		i = up;
	}
}
function siftUp(start) {
	let i = start, left = i * 2 + 1;
	while (left < length) {
		const right = left + 1, child = right >= length || total[heap[left]] < total[heap[right]] ? left : right;
		const t = heap[i]; heap[i] = heap[child]; heap[child] = t;
		i = child;
		left = i * 2 + 1;
	}
	siftDown(start, i);
}
function push(node) {
	heap[length++] = node;
	siftDown(0, length - 1);
}
/** Returns 1 when the slot already holds another cell: the server gives the walk up there. */
function add(x, y, g, from) {
	const i = (x + y * SIZE) & MASK;
	const known = nx[i] === x && ny[i] === y;
	if (known && g >= cost[i]) return 0;
	if (!known && (nx[i] || ny[i])) return 1;
	const reopen = !known || closed[i];
	nx[i] = x;
	ny[i] = y;
	cost[i] = g;
	parent[i] = from;
	total[i] = g + STRAIGHT * (Math.abs(goalX - x) + Math.abs(goalY - y));
	closed[i] = 0;
	if (reopen) {
		push(i);
	} else {
		const at = heap.indexOf(i);
		siftDown(0, at);
		siftUp(at);
	}
	return 0;
}

/**
 * @param {{cells: ArrayLike<number>, width: number, height: number}} gat
 * @param {number} walkable The bit a walkable cell has in `gat.cells`
 * @param {Int16Array|Array} out Cells of the walk, start included: x0, y0, x1, y1...
 * @returns {number} Cells in the walk (start included), or 0 when the server would refuse it
 */
export function serverPath(gat, walkable, x0, y0, x1, y1, out) {
	const { cells, width, height } = gat, right = width - 1, top = height - 1;
	if (x0 < 0 || y0 < 0 || x0 > right || y0 > top || x1 < 0 || y1 < 0 || x1 > right || y1 > top) return 0;
	if (!(cells[x1 + y1 * width] & walkable)) return 0;
	if (Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) > SIZE) return 0; // more steps than a walk has
	const free = (x, y) => (cells[x + y * width] & walkable) !== 0;
	nx.fill(0);
	ny.fill(0);
	closed.fill(0);
	length = 0;
	goalX = x1;
	goalY = y1;
	let node = (x0 + y0 * SIZE) & MASK;
	nx[node] = x0;
	ny[node] = y0;
	cost[node] = 0;
	parent[node] = -1;
	total[node] = STRAIGHT * (Math.abs(x1 - x0) + Math.abs(y1 - y0));
	push(node);
	for (;;) {
		if (!length) return 0;
		node = heap[0];
		heap[0] = heap[--length];
		if (length) siftUp(0);
		const x = nx[node], y = ny[node], g = cost[node];
		closed[node] = 1;
		if (x === x1 && y === y1) break;
		let dirs = 0, full = 0;
		if (y < top && free(x, y + 1)) dirs |= N;
		if (y > 0 && free(x, y - 1)) dirs |= S;
		if (x < right && free(x + 1, y)) dirs |= E;
		if (x > 0 && free(x - 1, y)) dirs |= W;
		if ((dirs & (S | E)) === (S | E) && free(x + 1, y - 1)) full += add(x + 1, y - 1, g + DIAGONAL, node);
		if (dirs & E) full += add(x + 1, y, g + STRAIGHT, node);
		if ((dirs & (N | E)) === (N | E) && free(x + 1, y + 1)) full += add(x + 1, y + 1, g + DIAGONAL, node);
		if (dirs & N) full += add(x, y + 1, g + STRAIGHT, node);
		if ((dirs & (N | W)) === (N | W) && free(x - 1, y + 1)) full += add(x - 1, y + 1, g + DIAGONAL, node);
		if (dirs & W) full += add(x - 1, y, g + STRAIGHT, node);
		if ((dirs & (S | W)) === (S | W) && free(x - 1, y - 1)) full += add(x - 1, y - 1, g + DIAGONAL, node);
		if (dirs & S) full += add(x, y - 1, g + STRAIGHT, node);
		if (full) return 0;
	}
	let steps = 0;
	for (let i = node; parent[i] >= 0; i = parent[i]) steps++;
	if (steps > SIZE) return 0;
	for (let i = node, j = steps; j >= 0; i = parent[i], j--) {
		out[j * 2] = nx[i];
		out[j * 2 + 1] = ny[i];
	}
	return steps + 1;
}
