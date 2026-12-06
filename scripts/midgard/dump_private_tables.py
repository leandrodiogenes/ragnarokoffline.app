"""Copia para SQL as tabelas que o login somente leitura dos mods não enxerga.

    python dump_private_tables.py <ragnarok-stack.exe> <saida.sql.gz>

`mod_store` guarda o saldo do Mercado, o banco de afixos e o álbum de cartas; `login`, as contas.
Usa `ragnarok-stack sql`, o comando de leitura do próprio app (roda com o jogo aberto e recusa
escrita). A resposta dele é limitada a 64 KB: cada bloco vem comprimido e em base64.
O arquivo tem as senhas (hash) das contas, como o backup oficial: não compartilhar.
"""
import base64
import gzip
import subprocess
import sys
import zlib

STACK, OUT = sys.argv[1:]
TABLES = {
    'mod_store': ('mod_name', 'scope', 'owner', 'path'),
    'login': ('account_id',),
}


def query(sql):
    r = subprocess.run([STACK, 'sql', sql], capture_output=True, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if r.returncode != 0:
        raise RuntimeError(r.stderr.decode('utf-8', 'replace').strip()[:300])
    return r.stdout.decode('utf-8', 'replace').replace('\r\n', '\n').split('\n', 1)[1]  # sem o cabeçalho


def dump(table, key):
    columns = query(f"SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = DATABASE()"
                    f" AND table_name = '{table}' ORDER BY ORDINAL_POSITION").split()
    create = query(f'SHOW CREATE TABLE `{table}`').split('\t', 1)[1].rstrip('\n')
    lines = [f'DROP TABLE IF EXISTS `{table}`;', create + ';']
    # Cada valor vai em hexadecimal; linha = valores separados por vírgula, "N" = NULL.
    row = "CONCAT_WS(','," + ','.join(f"COALESCE(CONCAT('x', HEX(CAST(`{c}` AS BINARY))), 'N')" for c in columns) + ')'
    names = ','.join(f'`{c}`' for c in columns)
    order = ','.join(f'`{c}`' for c in key)
    last, size, total = None, 1000, 0
    while True:
        # Avança pela chave, não por OFFSET: o jogo pode apagar linhas durante a cópia.
        where = ''
        if last is not None:
            where = ' WHERE (' + order + ') > (' + ','.join(
                v if v.isdigit() else f"CONVERT(UNHEX('{v[1:]}') USING ascii)" for v in last) + ')'
        sql = (f"SELECT CONCAT(COUNT(*), ':', COALESCE(TO_BASE64(COMPRESS(GROUP_CONCAT(r ORDER BY n SEPARATOR ';'))), ''))"
               f" FROM (SELECT {row} r, ROW_NUMBER() OVER (ORDER BY {order}) n FROM `{table}`{where} ORDER BY {order} LIMIT {size}) t")
        try:
            count, data = query(sql).split(':', 1)
            text = zlib.decompress(base64.b64decode(data)[4:]).decode('ascii') if int(count) else ''
            rows = text.split(';') if text else []
            if len(rows) != int(count):
                raise RuntimeError('bloco cortado')
        except (RuntimeError, ValueError, IndexError, zlib.error):
            if size <= 1:
                raise
            size = max(1, size // 2)
            continue
        if not rows:
            break
        values = [[None if v == 'N' else v[1:] for v in r.split(',')] for r in rows]
        if any(len(v) != len(columns) for v in values):
            raise RuntimeError(f'{table}: linha incompleta')
        for v in values:
            lines.append(f'INSERT INTO `{table}` ({names}) VALUES (' + ','.join(
                'NULL' if x is None else "''" if x == '' else f"X'{x}'" if c == 'str' else f"CONVERT(X'{x}' USING utf8mb4)"
                for c, x in zip(columns, v)) + ');')
        total += len(rows)
        last = []
        for k in key:
            x = values[-1][columns.index(k)]
            plain = bytes.fromhex(x).decode('ascii')
            last.append(plain if plain.isdigit() and k != 'path' and k != 'mod_name' else 'x' + x)
    return lines, total


with gzip.open(OUT, 'wt', encoding='utf-8', newline='\n') as out:
    for table, key in TABLES.items():
        lines, total = dump(table, key)
        if total == 0:
            sys.exit(f'{table}: nenhuma linha lida')
        out.write('\n'.join(lines) + '\n')
        print(f'{table}\t{total}')
