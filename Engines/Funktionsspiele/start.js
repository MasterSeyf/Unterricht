initSkinPicker();
updateLevelLocks();
updateFunctionPanels();
updateLevelInfo();
syncModeOptionCards(functionMode);
pathVisible = true;
try {
    const pair = readPreviewPair();
    p = pair.first;
    p2 = pair.second;
}
catch (_) {
    p = null;
    p2 = null;
}
load(1);
openSharedHash();
