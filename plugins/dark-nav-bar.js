// When the phone is in light mode, Android puts a light strip and grey buttons at the bottom of the screen.
// This turns that off for the loading screen and the app: her dark colours show there, with white buttons.
// It has to come before expo-splash-screen in app.json, because the later plugin writes its theme first.
const { AndroidConfig, withAndroidStyles } = require('expo/config-plugins');

const THEMES = [AndroidConfig.Styles.getAppThemeGroup(), { name: 'Theme.App.SplashScreen', parent: 'Theme.SplashScreen' }];
const OFF = [['android:enforceNavigationBarContrast', '29'], ['android:windowLightNavigationBar', '27']];

module.exports = (config) =>
  withAndroidStyles(config, (c) => {
    for (const parent of THEMES)
      for (const [name, targetApi] of OFF)
        c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, { add: true, parent, name, value: 'false', targetApi });
    return c;
  });
