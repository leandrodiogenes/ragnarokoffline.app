// Midgard -- pedaços de texto do Editor de NPCs, comuns ao npcedit.cpp (cadastro e script) e ao npcvida.cpp (gestos e andar).
#pragma once

#include <cctype>
#include <cstdlib>
#include <cstring>
#include <sstream>
#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

namespace midgard::npctexto {

inline bool digits(const std::string& s, size_t max = 9) { return !s.empty() && s.size() <= max && s.find_first_not_of("0123456789") == std::string::npos; }
inline int32 num(const std::string& s) { return static_cast<int32>(std::strtol(s.c_str(), nullptr, 10)); }
inline bool blank(const std::string& s) { return s.find_first_not_of(" \n") == std::string::npos; }
/// `max` > 0: o último pedaço leva o resto, com os separadores que tiver.
inline std::vector<std::string> split(const std::string& s, char by, size_t max = 0) {
	std::vector<std::string> out;
	size_t from = 0;
	while (from < s.size()) {
		const size_t to = max != 0 && out.size() + 1 == max ? std::string::npos : s.find(by, from);
		out.push_back(s.substr(from, to == std::string::npos ? to : to - from));
		if (to == std::string::npos)
			break;
		from = to + 1;
	}
	return out;
}
inline std::string pct(const std::string& s) {
	static const char* HEX = "0123456789ABCDEF";
	std::string o;
	for (const unsigned char c : s)
		if (std::isalnum(c) != 0 || c == '-' || c == '_' || c == '.')
			o += static_cast<char>(c);
		else {
			o += '%';
			o += HEX[c >> 4];
			o += HEX[c & 15];
		}
	return o;
}
inline bool unpct(const std::string& s, std::string& out) {
	out.clear();
	for (size_t i = 0; i < s.size(); ++i) {
		const unsigned char c = s[i];
		if (c == '%') {
			if (i + 2 >= s.size() || std::isxdigit(static_cast<unsigned char>(s[i + 1])) == 0 || std::isxdigit(static_cast<unsigned char>(s[i + 2])) == 0)
				return false;
			out += static_cast<char>(std::strtol(s.substr(i + 1, 2).c_str(), nullptr, 16));
			i += 2;
		} else if (std::isalnum(c) != 0 || std::strchr("-_.!~*'()", c) != nullptr)   // o que o encodeURIComponent deixa como está
			out += static_cast<char>(c);
		else
			return false;
	}
	return true;
}

}  // namespace midgard::npctexto
