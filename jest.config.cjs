module.exports={
 preset:'react-native',
 testMatch:['**/tests/ui/*.test.tsx'],
 setupFilesAfterEnv:['<rootDir>/tests/ui/setup.cjs'],
 transformIgnorePatterns:['node_modules/(?!((jest-)?react-native|@react-native(-community)?|react-native-reanimated|react-native-worklets|react-native-svg|@react-navigation)/)'],
};
