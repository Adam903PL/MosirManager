import { Tabs } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useAppTheme } from '@/constants/theme';
import { useUnreadNotifications } from '@/lib/useUnreadNotifications';

export default function TabsLayout() {
  const theme = useAppTheme();
  const unread = useUnreadNotifications();

  return (
    <Tabs
      screenOptions={{
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.textMuted,
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
        },
        headerStyle: {
          backgroundColor: theme.surface,
        },
        headerTintColor: theme.text,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Obiekty',
          tabBarIcon: ({ color, size }) => (
            <SymbolView
              name={{ ios: 'sportscourt.fill', android: 'stadium', web: 'stadium' }}
              tintColor={color}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="reservations"
        options={{
          title: 'Bilety',
          tabBarIcon: ({ color, size }) => (
            <SymbolView
              name={{
                ios: 'ticket.fill',
                android: 'confirmation_number',
                web: 'confirmation_number',
              }}
              tintColor={color}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: 'Powiadomienia',
          tabBarBadge: unread > 0 ? unread : undefined,
          tabBarIcon: ({ color, size }) => (
            <SymbolView
              name={{ ios: 'bell.fill', android: 'notifications', web: 'notifications' }}
              tintColor={color}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Konto',
          tabBarIcon: ({ color, size }) => (
            <SymbolView
              name={{ ios: 'person.crop.circle.fill', android: 'person', web: 'person' }}
              tintColor={color}
              size={size}
            />
          ),
        }}
      />
    </Tabs>
  );
}
