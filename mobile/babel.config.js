/**
 * Reanimated 4 needs the worklets Babel plugin, and `babel-preset-expo` does not add it --
 * grep the preset for "worklet" and there is nothing. Without this, every `useAnimatedStyle`
 * and every `'worklet'` function silently runs on the JS thread, which is the exact stutter
 * Reanimated exists to avoid. It fails quietly, so it is worth stating why this file exists.
 *
 * The plugin must stay last in the list.
 */
module.exports = function babelConfig(api) {
  api.cache(true);
  return {
    presets: ["babel-preset-expo"],
    plugins: ["react-native-worklets/plugin"],
  };
};
