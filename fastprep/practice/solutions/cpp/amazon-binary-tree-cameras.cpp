// Greedy bottom-up DFS with states 0 = needs cover, 1 = covered without camera, 2 = has camera. O(n).
static int camerasDfs(TreeNode* node, int& count) {
    if (!node) return 1;
    int left = camerasDfs(node->left, count);
    int right = camerasDfs(node->right, count);
    if (left == 0 || right == 0) {
        count++;
        return 2;
    }
    if (left == 2 || right == 2) return 1;
    return 0;
}

int solve(TreeNode* root) {
    int count = 0;
    if (camerasDfs(root, count) == 0) count++;
    return count;
}
