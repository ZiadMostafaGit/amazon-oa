// Fenwick tree over days: a dividend adds its amount at its day; a price query subtracts the prefix sum up to that day.
vector<long long> futurePrices(long long stockPrice, vector<vector<long long>>& dividends, vector<string>& operations) {
    const int MAXD = 1000000;
    vector<long long> tree(MAXD + 1, 0);
    auto add = [&](long long day, long long amt) {
        for (; day <= MAXD; day += day & -day) tree[day] += amt;
    };
    auto prefix = [&](long long day) {
        long long s = 0;
        for (day = min<long long>(day, MAXD); day > 0; day -= day & -day) s += tree[day];
        return s;
    };

    vector<vector<long long>> divs(dividends);
    for (auto& d : divs) add(d[1], d[0]);
    vector<long long> out;
    for (const string& op : operations) {
        stringstream ss(op);
        string kind;
        ss >> kind;
        if (kind == "PRICE") {
            long long day;
            ss >> day;
            out.push_back(stockPrice - prefix(day));
        } else {
            long long i, amt, day;
            ss >> i >> amt >> day;
            i--;
            add(divs[i][1], -divs[i][0]);
            divs[i] = {amt, day};
            add(day, amt);
        }
    }
    return out;
}
