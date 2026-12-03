import Image from "next/image";

export function Brand() {
  return <div className="brand">
    <Image src="/nomada-avatar.webp" alt="" width={46} height={43} loading="eager" unoptimized />
    <span><strong>NÓMADA</strong><small>LOGÍSTICA</small></span>
  </div>;
}
