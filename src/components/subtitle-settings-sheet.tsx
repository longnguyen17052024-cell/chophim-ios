import type { ReactNode } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chip } from '@/components/chip';
import { SubtitleOverlay } from '@/components/subtitle-overlay';
import { useAccent } from '@/context/source';
import {
  DEFAULT_SUBTITLE_STYLE,
  SUBTITLE_BOXES,
  SUBTITLE_BOX_LABELS,
  SUBTITLE_COLORS,
  SUBTITLE_FONT_SIZES,
  SUBTITLE_POSITION_LABELS,
  SUBTITLE_POSITIONS,
  SUBTITLE_SIZE_LABELS,
  type SubtitleStyle,
} from '@/lib/subtitle-style';
import { theme } from '@/theme';

interface SubtitleSettingsSheetProps {
  visible: boolean;
  onClose: () => void;
  value: SubtitleStyle;
  onChange: (value: SubtitleStyle) => void;
  enabled: boolean;
  onEnabledChange: (value: boolean) => void;
  available: boolean;
}

interface ToggleRowProps {
  label: string;
  hint: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}

function ToggleRow({ label, hint, value, onChange, disabled = false }: ToggleRowProps) {
  const { accent } = useAccent();
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleText}>
        <Text style={styles.rowTitle}>{label}</Text>
        <Text style={styles.rowHint}>{hint}</Text>
      </View>
      <Switch
        accessibilityLabel={label}
        disabled={disabled}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: theme.colors.surfaceHigh, true: accent }}
        thumbColor={theme.colors.white}
        ios_backgroundColor={theme.colors.surfaceHigh}
      />
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.chipRow}>{children}</View>
    </View>
  );
}

export function SubtitleSettingsSheet({
  visible,
  onClose,
  value,
  onChange,
  enabled,
  onEnabledChange,
  available,
}: SubtitleSettingsSheetProps) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const previewTop = value.position === 'mid' ? 52 : value.position === 'high' ? 18 : undefined;
  const previewBottom = value.position === 'low' ? 12 : undefined;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      presentationStyle="overFullScreen"
      supportedOrientations={[
        'portrait',
        'portrait-upside-down',
        'landscape',
        'landscape-left',
        'landscape-right',
      ]}
      onRequestClose={onClose}>
      <View style={styles.sheetOverlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Đóng cài đặt phụ đề"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />

        <View
          style={[
            styles.sheet,
            {
              maxHeight: Math.min(height * 0.9, 680),
              paddingBottom: insets.bottom + theme.spacing.lg,
            },
          ]}>
          <View style={styles.sheetHandle} />

          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.title}>Phụ đề</Text>
              <Text style={styles.subtitle}>Kiểu hiển thị phụ đề ngoài</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              hitSlop={8}
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
              <Text style={styles.closeText}>Đóng</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.scroll}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}>
            <ToggleRow
              label="Hiển thị phụ đề"
              hint={
                available
                  ? 'Bật hoặc tắt phụ đề của tập đang phát'
                  : 'Tập này không có phụ đề ngoài'
              }
              value={available && enabled}
              onChange={onEnabledChange}
              disabled={!available}
            />

            <View style={styles.previewSection}>
              <Text style={styles.sectionTitle}>Xem trước</Text>
              <View style={styles.previewFrame}>
                <SubtitleOverlay
                  text="Phụ đề hiển thị như thế này"
                  style={value}
                  top={previewTop}
                  bottom={previewBottom}
                />
              </View>
            </View>

            <Section title="Cỡ chữ">
              {SUBTITLE_FONT_SIZES.map((size) => (
                <Chip
                  key={size}
                  label={SUBTITLE_SIZE_LABELS[size]}
                  active={value.fontSize === size}
                  onPress={() => onChange({ ...value, fontSize: size })}
                />
              ))}
            </Section>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Màu chữ</Text>
              <View style={styles.swatchRow}>
                {SUBTITLE_COLORS.map((color) => {
                  const active = value.color === color.value;
                  return (
                    <Pressable
                      key={color.value}
                      accessibilityRole="button"
                      accessibilityLabel={`Màu ${color.label}`}
                      accessibilityState={{ selected: active }}
                      onPress={() => onChange({ ...value, color: color.value })}
                      style={({ pressed }) => [
                        styles.swatch,
                        { backgroundColor: color.value },
                        active && styles.swatchActive,
                        pressed && styles.pressed,
                      ]}>
                      <Text style={[styles.swatchCheck, !active && styles.swatchCheckHidden]}>
                        ✓
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Section title="Nền phụ đề">
              {SUBTITLE_BOXES.map((box) => (
                <Chip
                  key={box}
                  label={SUBTITLE_BOX_LABELS[box]}
                  active={value.box === box}
                  onPress={() => onChange({ ...value, box })}
                />
              ))}
            </Section>

            <Section title="Vị trí">
              {SUBTITLE_POSITIONS.map((position) => (
                <Chip
                  key={position}
                  label={SUBTITLE_POSITION_LABELS[position]}
                  active={value.position === position}
                  onPress={() => onChange({ ...value, position })}
                />
              ))}
            </Section>

            <ToggleRow
              label="Viền chữ"
              hint="Tăng độ tương phản quanh chữ khi nền video sáng"
              value={value.outline}
              onChange={(outline) => onChange({ ...value, outline })}
            />

            <ToggleRow
              label="Chữ đậm"
              hint="Dùng khi phụ đề khó đọc ở cỡ nhỏ"
              value={value.bold}
              onChange={(bold) => onChange({ ...value, bold })}
            />

            <View style={styles.footer}>
              <Pressable
                accessibilityRole="button"
                onPress={() => onChange({ ...DEFAULT_SUBTITLE_STYLE })}
                style={({ pressed }) => [styles.reset, pressed && styles.pressed]}>
                <Text style={styles.resetText}>Đặt lại mặc định</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={onClose}
                style={({ pressed }) => [styles.done, pressed && styles.pressed]}>
                <Text style={styles.doneText}>Xong</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  sheet: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    marginBottom: theme.spacing.sm,
    borderRadius: 2,
    backgroundColor: theme.colors.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingBottom: theme.spacing.sm,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '900',
  },
  subtitle: {
    color: theme.colors.textDim,
    fontSize: 12,
    fontWeight: '600',
  },
  close: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  closeText: {
    color: theme.colors.textDim,
    fontSize: 12,
    fontWeight: '700',
  },
  scroll: {
    flexShrink: 1,
  },
  content: {
    paddingBottom: theme.spacing.sm,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.borderSoft,
  },
  toggleText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  rowHint: {
    color: theme.colors.textFaint,
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 15,
  },
  previewSection: {
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.sm,
  },
  previewFrame: {
    height: 170,
    marginTop: theme.spacing.sm,
    borderRadius: theme.radius.lg,
    backgroundColor: '#07080D',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  section: {
    paddingTop: theme.spacing.lg,
  },
  sectionTitle: {
    color: theme.colors.textDim,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.sm,
  },
  swatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    marginTop: theme.spacing.sm,
  },
  swatch: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: theme.colors.border,
  },
  swatchActive: {
    borderWidth: 3,
    borderColor: theme.colors.brand,
  },
  swatchCheck: {
    color: theme.colors.onBrand,
    fontSize: 14,
    fontWeight: '900',
  },
  swatchCheckHidden: {
    opacity: 0,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingTop: theme.spacing.xl,
  },
  reset: {
    flex: 1,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  resetText: {
    color: theme.colors.textDim,
    fontSize: 13,
    fontWeight: '700',
  },
  done: {
    flex: 1,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.brand,
  },
  doneText: {
    color: theme.colors.onBrand,
    fontSize: 13,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.7,
  },
});
