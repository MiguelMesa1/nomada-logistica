import Image from "next/image";
import { destinationKey } from "@/lib/destination-coverage";

const carrierLogos = new Map([
  ["coordinadora", "coordinadora"], ["domina", "domina"], ["envia", "envia"],
  ["inter rapidisimo", "inter-rapidisimo"], ["tcc", "tcc"],
]);

export function CarrierLogo({ carrier }: { carrier: string }) {
  const logo = carrierLogos.get(destinationKey(carrier));
  return logo ? <Image className="coverage-carrier-logo" data-carrier={logo}
    src={`/transportadoras/${logo}.webp`} width={68} height={30} alt="" unoptimized /> : null;
}
