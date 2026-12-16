"""Ponte por pacote (épico 53, #773): tamanhos dos pacotes 0x0CF0-0x0CF2 no roBrowser.

O NetworkManager lê um pacote pelo tamanho da tabela (PacketLength). ID sem tamanho faz o client engolir
tudo o que chegou junto, então os três entram como variáveis (-1), ao lado do 0x097f que o fork já acrescenta.
O resto (registrar, receber, mandar e o aperto de mão) fica em patches/client/PluginWindows.mjs.
Servidor: third-party/midgard/files/src/map/midgard/ponte.hpp (pelo apply-midgard.py)."""
from selo import add_after

ANCHOR = "packets_len[0x0980] = packets_len[0x0980] || 7;"
ADDITION = ("\n\t\t// Ponte por pacote (#773): pedido, resposta e aviso das janelas, tamanho variável."
            "\n\t\tpackets_len[0x0cf0] = -1;"
            "\n\t\tpackets_len[0x0cf1] = -1;"
            "\n\t\tpackets_len[0x0cf2] = -1;")


def apply(root, rb):
    path = rb / "src/Network/PacketLength.js"
    s = path.read_text(encoding="utf-8")
    s = add_after(s, ANCHOR, ADDITION, "packets_len[0x0cf1]", path)
    path.write_bytes(s.encode("utf-8"))
    print("installed ponte por pacote (tamanhos 0x0cf0-0x0cf2)")
