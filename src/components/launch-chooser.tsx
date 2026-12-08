import { Image } from 'expo-image';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { brandLogo, hentaizetLogo } from '@/assets';
import { sourceAccents, theme } from '@/theme';
import type { AppSource } from '@/types/models';

export function LaunchChooser({
  onSelect,
}: {
  onSelect: (source: AppSource) => void;
}) {
  const [confirming, setConfirming] = useState(false);

  if (confirming) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.confirmContent}
          showsVerticalScrollIndicator={false}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại chọn nguồn"
            onPress={() => setConfirming(false)}
            style={({ pressed }) => [styles.confirmBack, pressed && styles.pressed]}>
            <Text style={styles.confirmBackText}>‹ Chọn nguồn khác</Text>
          </Pressable>

          <View style={styles.adultBadgeLarge}>
            <Text style={styles.adultBadgeLargeText}>18+</Text>
          </View>
          <Text style={styles.confirmTitle}>Nội dung dành cho người lớn</Text>
          <Text style={styles.confirmText}>
            Hentaizet chứa phim hoạt hình khiêu dâm và nội dung nhạy cảm. Khu vực này
            chỉ dành cho người từ 18 tuổi trở lên.
          </Text>
          <Text style={styles.confirmText}>
            Bằng cách tiếp tục, bạn xác nhận mình đủ 18 tuổi và tự chịu trách nhiệm
            về việc xem nội dung này.
          </Text>

          <Pressable
            accessibilityRole="button"
            onPress={() => onSelect('hentaizet')}
            style={({ pressed }) => [styles.confirmButton, pressed && styles.pressed]}>
            <Text style={styles.confirmButtonText}>Tôi đủ 18 tuổi · Tiếp tục</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setConfirming(false)}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
            <Text style={styles.secondaryButtonText}>Quay lại</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
        <View style={styles.brandBlock}>
          <Image
            source={brandLogo}
            style={styles.logo}
            contentFit="contain"
            accessibilityLabel="Chophim"
          />
          <Text style={styles.kicker}>CHỌN NGUỒN PHIM</Text>
          <Text style={styles.title}>Hôm nay bạn muốn xem gì?</Text>
          <Text style={styles.subtitle}>
            Mỗi lần mở ứng dụng, bạn có thể chọn lại nguồn. Thư viện và lịch sử xem
            của hai nguồn được tách riêng.
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Mở Chophim"
          onPress={() => onSelect('chophim')}
          style={({ pressed }) => [styles.card, styles.chophimCard, pressed && styles.pressed]}>
          <View style={styles.cardTop}>
            <Image source={brandLogo} style={styles.cardLogo} contentFit="contain" />
            <View style={styles.cardChevron}>
              <Text style={styles.cardChevronText}>›</Text>
            </View>
          </View>
          <Text style={styles.cardTitle}>Chophim</Text>
          <Text style={styles.cardText}>
            Phim bộ, phim lẻ, chiếu rạp và truyền hình với phụ đề tiếng Việt.
          </Text>
          <View style={styles.tagRow}>
            <View style={styles.tag}>
              <Text style={styles.tagText}>Phim Việt · Quốc tế</Text>
            </View>
            <View style={styles.tag}>
              <Text style={styles.tagText}>Phụ đề ngoài</Text>
            </View>
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Mở Hentaizet, nội dung 18 cộng"
          onPress={() => setConfirming(true)}
          style={({ pressed }) => [styles.card, styles.hentaiCard, pressed && styles.pressed]}>
          <View style={styles.cardTop}>
            <View style={styles.wordmarkBlock}>
              <View style={styles.hentaiLogoTile}>
                <Image
                  source={hentaizetLogo}
                  style={styles.hentaiLogo}
                  contentFit="contain"
                  accessibilityLabel="Hentaizet"
                />
              </View>
              <Text style={styles.wordmark}>HENTAIZET</Text>
              <View style={styles.adultBadge}>
                <Text style={styles.adultBadgeText}>18+</Text>
              </View>
            </View>
            <View style={[styles.cardChevron, styles.cardChevronHentaizet]}>
              <Text style={[styles.cardChevronText, { color: sourceAccents.hentaizet.accent }]}>
                ›
              </Text>
            </View>
          </View>
          <Text style={styles.cardTitle}>Hentaizet</Text>
          <Text style={styles.cardText}>
            Kho phim hoạt hình 18+ bản đẹp, cập nhật tập mới và phát trực tiếp trong
            ứng dụng.
          </Text>
          <View style={styles.tagRow}>
            <View style={styles.tag}>
              <Text style={styles.tagText}>Hoạt hình 18+</Text>
            </View>
            <View style={styles.tag}>
              <Text style={styles.tagText}>Yêu cầu xác nhận tuổi</Text>
            </View>
          </View>
        </Pressable>

        <Text style={styles.footer}>
          Bạn có thể đổi nguồn bất cứ lúc nào bằng nút nguồn ở góc trên màn hình.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.bgSoft,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.xxxl,
    gap: theme.spacing.lg,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  brandBlock: {
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.sm,
  },
  logo: {
    width: 136,
    height: 44,
    marginBottom: theme.spacing.sm,
  },
  kicker: {
    color: theme.colors.brand,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2.4,
  },
  title: {
    color: theme.colors.text,
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '900',
    letterSpacing: -0.8,
  },
  subtitle: {
    color: theme.colors.textDim,
    fontSize: 14,
    lineHeight: 21,
  },
  card: {
    borderRadius: theme.radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: theme.spacing.lg,
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.surface,
  },
  chophimCard: {
    borderColor: 'rgba(250, 204, 21, 0.38)',
    backgroundColor: 'rgba(250, 204, 21, 0.06)',
  },
  hentaiCard: {
    borderColor: 'rgba(255, 75, 43, 0.42)',
    backgroundColor: 'rgba(255, 75, 43, 0.07)',
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 40,
  },
  cardLogo: {
    width: 126,
    height: 38,
  },
  wordmarkBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  wordmark: {
    color: sourceAccents.hentaizet.accent,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 2.2,
  },
  hentaiLogoTile: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: theme.colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 75, 43, 0.45)',
    overflow: 'hidden',
  },
  hentaiLogo: {
    width: 34,
    height: 34,
    margin: 3,
  },
  adultBadge: {
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.errorBorder,
    backgroundColor: theme.colors.errorSoft,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  adultBadgeText: {
    color: theme.colors.error,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  cardChevron: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceAlt,
  },
  cardChevronText: {
    color: theme.colors.brand,
    fontSize: 25,
    lineHeight: 27,
    marginTop: -2,
  },
  cardChevronHentaizet: {
    backgroundColor: 'rgba(255, 75, 43, 0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 75, 43, 0.35)',
  },
  cardTitle: {
    color: theme.colors.text,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  cardText: {
    color: theme.colors.textDim,
    fontSize: 13,
    lineHeight: 20,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.xs,
  },
  tag: {
    borderRadius: theme.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    paddingHorizontal: 9,
    paddingVertical: 4,
    backgroundColor: theme.colors.bg,
  },
  tagText: {
    color: theme.colors.textFaint,
    fontSize: 10,
    fontWeight: '700',
  },
  footer: {
    color: theme.colors.textFaint,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: theme.spacing.sm,
  },
  confirmContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.xxxl,
    gap: theme.spacing.md,
    maxWidth: 620,
    width: '100%',
    alignSelf: 'center',
  },
  confirmBack: {
    alignSelf: 'flex-start',
    paddingVertical: theme.spacing.sm,
  },
  confirmBackText: {
    color: theme.colors.textDim,
    fontSize: 14,
    fontWeight: '700',
  },
  adultBadgeLarge: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    backgroundColor: theme.colors.errorSoft,
    borderWidth: 2,
    borderColor: theme.colors.errorBorder,
    marginVertical: theme.spacing.md,
  },
  adultBadgeLargeText: {
    color: theme.colors.error,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 1,
  },
  confirmTitle: {
    color: theme.colors.text,
    fontSize: 27,
    lineHeight: 33,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  confirmText: {
    color: theme.colors.textDim,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  confirmButton: {
    marginTop: theme.spacing.lg,
    backgroundColor: sourceAccents.hentaizet.accent,
    borderRadius: theme.radius.pill,
    paddingVertical: 15,
    alignItems: 'center',
  },
  confirmButtonText: {
    color: sourceAccents.hentaizet.onAccent,
    fontSize: 15,
    fontWeight: '900',
  },
  secondaryButton: {
    borderRadius: theme.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    paddingVertical: 13,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.72,
  },
});
