// Two stacks: the active history and a redo stack that each new EXECUTE clears. O(total output).
vector<string> runUndoRedoHistory(vector<vector<string>>& operations) {
    vector<string> active, redo, out;
    for (auto& op : operations) {
        if (op[0] == "EXECUTE") {
            active.push_back(op[1]);
            redo.clear();
        } else if (op[0] == "UNDO") {
            if (!active.empty()) { redo.push_back(active.back()); active.pop_back(); }
        } else {   // REDO
            if (!redo.empty()) { active.push_back(redo.back()); redo.pop_back(); }
        }
        string line;
        for (size_t i = 0; i < active.size(); i++) line += (i ? "|" : "") + active[i];
        out.push_back(line);
    }
    return out;
}
