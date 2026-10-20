import type { Metadata } from "next";
import { SlipUploadForm } from "@/components/site/slip-upload-form";
import { BANK } from "@/content/site";
import { uploadPaymentSlip } from "./actions";

// Personal page (011): not indexed, not in the sitemap.
export const metadata: Metadata = {
  title: "Upload payment slip",
  robots: { index: false, follow: false },
};

export default function PaymentSlipPage() {
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-8">
      <h1 className="mb-2 text-2xl font-semibold">Upload payment slip</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        Paid by bank transfer? Send us the slip here. Enter your order number and the phone number you gave when
        ordering. We will check the payment and call you.
      </p>
      <div className="mb-6 space-y-1 rounded-md bg-muted p-4 text-sm">
        <p className="font-medium">Bank details</p>
        <p>Bank: {BANK.bank}</p>
        <p>Account title: {BANK.accountTitle}</p>
        <p>Account number: {BANK.accountNumber}</p>
      </div>
      <SlipUploadForm action={uploadPaymentSlip} />
    </main>
  );
}
