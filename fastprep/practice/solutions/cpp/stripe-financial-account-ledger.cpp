// Event simulation: work out each fund's settlement day from cutoff and business-day rules, then sum settled funds per BALANCE. O(commands * funds).
static bool isBusiness(long long day) { return ((day - 1) % 7) + 1 <= 5; }

static long long nextBusiness(long long day) {
    day++;
    while (!isBusiness(day)) day++;
    return day;
}

static pair<long long, int> parseTs(const string& token) {
    size_t comma = token.find(',');
    if (comma == string::npos) return {stoll(token), 0};
    return {stoll(token.substr(0, comma)), stoi(token.substr(comma + 1))};
}

string processLedger(vector<string>& commands) {
    map<string, long long> starting;
    map<string, vector<pair<long long, long long>>> settled;   // account -> (settlement day, amount)
    map<pair<string, long long>, long long> achDaily, achWeekly;
    vector<string> results;

    for (const string& line : commands) {
        istringstream in(line);
        vector<string> parts;
        for (string w; in >> w;) parts.push_back(w);
        const string& kind = parts[0];

        if (kind == "INIT") {
            if (!starting.count(parts[1])) {
                starting[parts[1]] = stoll(parts[2]);
                settled[parts[1]];
            }
        } else if (kind == "FUND") {
            auto [day, hour] = parseTs(parts[1]);
            const string& acct = parts[2];
            const string& method = parts[3];
            long long amount = stoll(parts[4]);
            if (!starting.count(acct)) continue;

            if (method == "STABLECOIN") {
                settled[acct].push_back({day, amount});
                continue;
            }
            int cutoff = method == "WIRE" ? 17 : 20;
            long long eff;
            if (!isBusiness(day)) {
                eff = day;
                while (!isBusiness(eff)) eff++;
            } else if (hour < cutoff) {
                eff = day;
            } else {
                eff = nextBusiness(day);
            }

            if (method == "WIRE") {
                settled[acct].push_back({eff, amount});
            } else {
                auto dkey = make_pair(acct, eff);
                auto wkey = make_pair(acct, (eff - 1) / 7);
                if (achDaily[dkey] + amount > 5000000) continue;
                if (achWeekly[wkey] + amount > 10000000) continue;
                achDaily[dkey] += amount;
                achWeekly[wkey] += amount;
                settled[acct].push_back({nextBusiness(eff), amount});
            }
        } else if (kind == "BALANCE") {
            long long day = parseTs(parts[1]).first;
            const string& acct = parts[2];
            if (!starting.count(acct)) {
                results.push_back("FAILURE");
            } else {
                long long total = starting[acct];
                for (auto [sday, amount] : settled[acct])
                    if (sday <= day) total += amount;
                results.push_back(to_string(total));
            }
        }
    }
    string out;
    for (size_t i = 0; i < results.size(); i++) out += (i ? "," : "") + results[i];
    return out;
}
