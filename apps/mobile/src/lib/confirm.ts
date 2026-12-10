import { Alert, Platform } from 'react-native';

/** Use the browser dialog on Expo Web, where Alert.alert has no implementation. */
export function confirmAction(
  title: string,
  message: string,
  confirmLabel: string,
  onConfirm: () => void | Promise<void>,
): void {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n${message}`)) void onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Nie', style: 'cancel' },
    { text: confirmLabel, style: 'destructive', onPress: () => void onConfirm() },
  ]);
}
