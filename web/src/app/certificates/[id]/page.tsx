import React from "react";
import { CertificateDetailClient } from "./CertificateDetailClient";

export default async function CertificateDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CertificateDetailClient rawId={id} />;
}
