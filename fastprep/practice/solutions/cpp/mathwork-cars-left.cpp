// Asteroid collision on indices: right-movers wait on a stack and each left-mover fights them. O(n).
vector<int> carsLeft(int n, vector<int>& direction, vector<int>& strength) {
    vector<int> stack;
    for (int i = 0; i < n; i++) {
        if (direction[i] == 1) { stack.push_back(i); continue; }
        bool alive = true;
        while (!stack.empty() && direction[stack.back()] == 1) {
            int top = stack.back();
            if (strength[top] < strength[i]) { stack.pop_back(); continue; }
            if (strength[top] == strength[i]) stack.pop_back();
            alive = false;
            break;
        }
        if (alive) stack.push_back(i);
    }
    return stack;
}
