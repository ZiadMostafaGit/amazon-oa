// Direct simulation with a map of credentials and a set of active sessions. O(total input length).
vector<string> returnRecords(vector<string>& attempts) {
    unordered_map<string, string> passwords;
    unordered_set<string> loggedIn;
    vector<string> out;
    for (const string& request : attempts) {
        istringstream in(request);
        string action, user, pwd;
        in >> action >> user >> pwd;
        if (action == "register") {
            if (passwords.count(user)) {
                out.push_back("Register Unsuccessfully");
            } else {
                passwords[user] = pwd;
                out.push_back("Registered Successfully");
            }
        } else if (action == "login") {
            auto it = passwords.find(user);
            if (it != passwords.end() && it->second == pwd && !loggedIn.count(user)) {
                loggedIn.insert(user);
                out.push_back("Logged In Successfully");
            } else {
                out.push_back("Login Unsuccessfully");
            }
        } else {
            if (loggedIn.erase(user)) out.push_back("Logged Out Successfully");
            else out.push_back("Logout Unsuccessfully");
        }
    }
    return out;
}
