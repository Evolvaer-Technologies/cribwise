# Pulse house status review

| Surface | Light | Dark |
| --- | --- | --- |
| Web component gallery | [Light](web-light.png) | [Dark](web-dark.png) |
| Homes at 390 px | [Light](homes-light.png) | [Dark](homes-dark.png) |
| Expo Go on iOS Simulator | [Light](ios-light.png) | [Dark](ios-dark.png) |
| Expo Go on Android Emulator | [Light](android-light.png) | [Dark](android-dark.png) |

The galleries rendered the actual web and native components in temporary local harnesses with existing example photos. No gallery route ships with the app. The native captures include Expo development controls. The Homes screenshots show the horizontally scrollable card row with hidden scrollbars on the integrated web route.

## State guide

The nine examples in reading order use active and viewed counts of 1/0, 3/0, 3/1, 3/3, 4/3, 2/1, 1/1, 16/5 and the create variant. Expired and withdrawn examples show the remaining active updates. The dense example is a rendering stress case and does not change publishing limits.

The status shape and segment model live in `packages/design-tokens/pulse-home.ts`. Each active item can supply its viewed flag in order. With aggregate-only data, the component groups viewed segments together. Above eight items the visual segments represent proportions, while the badge shows unseen counts up to 99+. The clickable parent owns focus, navigation and accessible naming.

## Validation

Web and mobile type checks passed. Vitest passed 930 web and 21 mobile tests. The targeted Chromium run passed 22 cases, including viewer keyboard access, accessibility scans, responsive layouts, saved homes and comparisons. Both Expo application bundles exported. The iOS and Android captures verify isolated native rendering on virtual devices. Physical-device testing and production release remain separate.
