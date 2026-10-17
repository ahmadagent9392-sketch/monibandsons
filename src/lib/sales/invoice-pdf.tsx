import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatPaisa } from "@/lib/money";
import { formatQuantity } from "@/lib/quantity";
import { formatInvoiceDate, type InvoiceDetail } from "./invoice";

// A4 invoice (004 D8). Built-in Helvetica only: English text, no font files.
// `logo` is the bytes of public/brand/logo.png when the client has supplied one;
// until then the shop name is printed as text.

const styles = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica", color: "#111" },
  top: { flexDirection: "row", justifyContent: "space-between", marginBottom: 24 },
  logo: { width: 120, height: 48, objectFit: "contain", objectPositionX: 0 },
  shopName: { fontSize: 20, fontFamily: "Helvetica-Bold" },
  muted: { color: "#555" },
  right: { textAlign: "right" },
  title: { fontSize: 18, fontFamily: "Helvetica-Bold", marginBottom: 4 },
  bold: { fontFamily: "Helvetica-Bold" },
  customer: { marginBottom: 16 },
  tableHeader: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#111",
    paddingBottom: 4,
    fontFamily: "Helvetica-Bold",
  },
  row: { flexDirection: "row", paddingVertical: 4, borderBottomWidth: 0.5, borderBottomColor: "#ccc" },
  colNo: { width: "7%" },
  colName: { width: "43%" },
  colQty: { width: "18%", textAlign: "right" },
  colPrice: { width: "16%", textAlign: "right" },
  colTotal: { width: "16%", textAlign: "right" },
  totals: { marginTop: 14, marginLeft: "auto", width: "50%" },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 },
  grand: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 4,
    marginVertical: 2,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#111",
    fontSize: 12,
    fontFamily: "Helvetica-Bold",
  },
  footer: { position: "absolute", bottom: 24, left: 40, right: 40, textAlign: "center", color: "#555" },
});

export function InvoicePdf({ invoice, logo }: { invoice: InvoiceDetail; logo?: Buffer | null }) {
  const { branch } = invoice;
  const customer = [invoice.customerName, invoice.customerPhone].filter(Boolean).join(" · ");

  return (
    <Document title={`Invoice ${invoice.number}`} author="Munzir and Sons" creator="Munzir and Sons">
      <Page size="A4" style={styles.page}>
        <View style={styles.top}>
          <View>
            {logo ? (
              // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image has no alt prop
              <Image src={{ data: logo, format: "png" }} style={styles.logo} />
            ) : (
              <Text style={styles.shopName}>Munzir and Sons</Text>
            )}
            <Text style={styles.bold}>{branch.name}</Text>
            {branch.address && <Text style={styles.muted}>{branch.address}</Text>}
            {branch.phone && <Text style={styles.muted}>Tel: {branch.phone}</Text>}
          </View>
          <View style={styles.right}>
            <Text style={styles.title}>INVOICE</Text>
            <Text style={styles.bold}>{invoice.number}</Text>
            <Text style={styles.muted}>{formatInvoiceDate(invoice.createdAt)}</Text>
          </View>
        </View>

        {customer !== "" && (
          <View style={styles.customer}>
            <Text style={styles.muted}>Customer</Text>
            <Text>{customer}</Text>
          </View>
        )}

        <View style={styles.tableHeader}>
          <Text style={styles.colNo}>#</Text>
          <Text style={styles.colName}>Product</Text>
          <Text style={styles.colQty}>Qty</Text>
          <Text style={styles.colPrice}>Price (Rs)</Text>
          <Text style={styles.colTotal}>Total (Rs)</Text>
        </View>
        {invoice.lines.map((line, i) => (
          <View key={line.id} style={styles.row} wrap={false}>
            <Text style={styles.colNo}>{i + 1}</Text>
            <Text style={styles.colName}>{line.productName}</Text>
            <Text style={styles.colQty}>
              {formatQuantity(line.quantity)} {line.unit}
            </Text>
            <Text style={styles.colPrice}>{formatPaisa(line.unitPricePaisa)}</Text>
            <Text style={styles.colTotal}>{formatPaisa(line.lineTotalPaisa)}</Text>
          </View>
        ))}

        <View style={styles.totals} wrap={false}>
          <View style={styles.totalRow}>
            <Text style={styles.muted}>Subtotal</Text>
            <Text>{formatPaisa(invoice.subtotalPaisa)}</Text>
          </View>
          {invoice.discountPaisa > 0 && (
            <View style={styles.totalRow}>
              <Text style={styles.muted}>Discount</Text>
              <Text>-{formatPaisa(invoice.discountPaisa)}</Text>
            </View>
          )}
          <View style={styles.grand}>
            <Text>Total (Rs)</Text>
            <Text>{formatPaisa(invoice.totalPaisa)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.muted}>Cash received</Text>
            <Text>{formatPaisa(invoice.cashReceivedPaisa)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.muted}>Change</Text>
            <Text>{formatPaisa(invoice.changePaisa)}</Text>
          </View>
        </View>

        <Text
          style={styles.footer}
          fixed
          render={({ pageNumber, totalPages }) =>
            `Thank you for your business · ${invoice.number} · Page ${pageNumber} of ${totalPages}`
          }
        />
      </Page>
    </Document>
  );
}

/** A file name that is safe in a Content-Disposition header: "SHOP-2026-000001.pdf". */
export function invoicePdfFileName(number: string): string {
  const safe = number.replace(/[^A-Za-z0-9._-]/g, "_");
  return `${safe || "invoice"}.pdf`;
}
