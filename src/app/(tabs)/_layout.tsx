import { NativeTabs } from 'expo-router/native-tabs';

import { useAccent } from '@/context/source';
import { theme } from '@/theme';

export default function TabsLayout() {
  const { accent, accentSoft } = useAccent();
  return (
    <NativeTabs
      tintColor={accent}
      iconColor={{ default: theme.colors.textDim, selected: accent }}
      labelStyle={{
        color: theme.colors.textDim,
        selected: { color: theme.colors.text },
      }}
      indicatorColor={accentSoft}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon
          sf={{ default: 'house', selected: 'house.fill' }}
          md={{ default: 'home', selected: 'home' }}
        />
        <NativeTabs.Trigger.Label>Trang chủ</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="browse">
        <NativeTabs.Trigger.Icon
          sf={{ default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' }}
          md={{ default: 'grid_view', selected: 'grid_view' }}
        />
        <NativeTabs.Trigger.Label>Khám phá</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="search">
        <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
        <NativeTabs.Trigger.Label>Tìm kiếm</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="library">
        <NativeTabs.Trigger.Icon
          sf={{ default: 'bookmark', selected: 'bookmark.fill' }}
          md={{ default: 'bookmark', selected: 'bookmark' }}
        />
        <NativeTabs.Trigger.Label>Thư viện</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
