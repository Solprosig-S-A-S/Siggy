import React from "react";
import "./OrderFocus.css";

type Props = {
  source: string;
  reference?: string;
  company?: string;
  service?: string;
  status?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
};

export function OrderFocus({source,reference,company,service,status,children,className=""}:Props) {
  return <div className={"order-focus "+className}>
    <small>{[source,reference].filter(Boolean).join(" · ")}</small>
    <strong>{company?.trim() || "Empresa por definir"}</strong>
    {service && <span>{service}</span>}
    {status && <b>{status}</b>}
    {children}
  </div>;
}
