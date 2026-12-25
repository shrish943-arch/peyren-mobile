import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import Pdf from "react-native-pdf";
import { useAppState } from "@/lib/app-state";

export default function PdfDocument({ url, title }: { url: string; title: string }) {
  const { colors } = useAppState();
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [error, setError] = useState<string | null>(null);

  return (
    <View style={styles.container}>
      <Pdf
        source={{ uri: url, cache: false }}
        style={[styles.pdf, { backgroundColor: colors.background }]}
        fitPolicy={0}
        minScale={1}
        maxScale={4}
        enableDoubleTapZoom
        trustAllCerts={false}
        renderActivityIndicator={() => (
          <View style={styles.center}>
            <ActivityIndicator color={colors.primary} size="large" />
            <Text style={[styles.message, { color: colors.mutedForeground }]}>Loading PDF inside Peyren…</Text>
          </View>
        )}
        onLoadComplete={(numberOfPages) => {
          setPages(numberOfPages);
          setError(null);
        }}
        onPageChanged={(currentPage, numberOfPages) => {
          setPage(currentPage);
          setPages(numberOfPages);
        }}
        onError={(loadError) => setError(loadError.message || "This PDF could not be displayed.")}
      />
      {pages > 0 && !error ? (
        <View style={[styles.pageBadge, { backgroundColor: colors.card }]}>
          <Text style={[styles.pageText, { color: colors.foreground }]}>Page {page} of {pages}</Text>
        </View>
      ) : null}
      {error ? (
        <View style={[styles.error, { backgroundColor: colors.card }]}>
          <Text style={[styles.errorText, { color: colors.destructive }]}>{error}</Text>
          <Text style={[styles.message, { color: colors.mutedForeground }]}>Close the viewer and try again.</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  pdf: { flex: 1, width: "100%" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  pageBadge: {
    position: "absolute",
    bottom: 18,
    alignSelf: "center",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  pageText: { fontFamily: "Nunito_700Bold", fontSize: 12 },
  error: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", padding: 28, gap: 10 },
  errorText: { fontFamily: "Nunito_700Bold", fontSize: 14, textAlign: "center" },
  message: { fontFamily: "Nunito_500Medium", fontSize: 13, textAlign: "center" },
});
