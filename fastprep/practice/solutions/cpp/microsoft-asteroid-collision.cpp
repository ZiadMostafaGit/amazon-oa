// Stack simulation: right-movers wait on the stack and collide with each incoming left-mover. O(n).
vector<int> asteroidCollision(vector<int>& asteroids) {
    vector<int> stack;
    for (int a : asteroids) {
        bool alive = true;
        while (alive && a < 0 && !stack.empty() && stack.back() > 0) {
            if (stack.back() < -a) { stack.pop_back(); continue; }
            if (stack.back() == -a) stack.pop_back();
            alive = false;
        }
        if (alive) stack.push_back(a);
    }
    return stack;
}
