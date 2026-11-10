// Split on '.' or ':' and validate each segment against the IPv4 / IPv6 rules. O(n).
static vector<string> splitOn(const string& s, char sep) {
    vector<string> parts(1);
    for (char c : s) {
        if (c == sep) parts.emplace_back();
        else parts.back() += c;
    }
    return parts;
}

string validIPAddress(string& queryIP) {
    long dots = count(queryIP.begin(), queryIP.end(), '.');
    long colons = count(queryIP.begin(), queryIP.end(), ':');
    if (dots == 3 && colons == 0) {
        for (const string& p : splitOn(queryIP, '.')) {
            if (p.empty() || p.size() > 3) return "Neither";
            for (char c : p)
                if (c < '0' || c > '9') return "Neither";
            if (p.size() > 1 && p[0] == '0') return "Neither";
            if (stoi(p) > 255) return "Neither";
        }
        return "IPv4";
    }
    if (colons == 7 && dots == 0) {
        for (const string& g : splitOn(queryIP, ':')) {
            if (g.empty() || g.size() > 4) return "Neither";
            for (char c : g)
                if (!isxdigit((unsigned char)c)) return "Neither";
        }
        return "IPv6";
    }
    return "Neither";
}
