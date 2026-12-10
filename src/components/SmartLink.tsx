import type { AnchorHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";

/* SmartLink: absolute URLs (http/https/tel/mailto) open normally;
   anything starting with "/" is an internal route in this clone. */
export function SmartLink({
  to,
  children,
  className,
  ...rest
}: { to: string; children: ReactNode; className?: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  const isExternal = /^(https?:|tel:|mailto:)/.test(to);
  if (isExternal) {
    return (
      <a href={to} target={to.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className={className} {...rest}>
        {children}
      </a>
    );
  }
  return (
    <Link to={to} className={className} {...rest}>
      {children}
    </Link>
  );
}

export function FdicMark({ className = "" }: { className?: string }) {
  return (
    <svg width="38" height="17" viewBox="0 0 38 17" aria-label="FDIC Logo" role="img" className={className}>
      <g fill="currentColor">
        <path fillRule="evenodd" clipRule="evenodd" d="M8.79102 0.673615H13.9183C18.5271 0.673615 21.4825 3.66654 21.4825 8.34109C21.4825 13.5134 18.216 16.0328 13.0138 16.0328H8.79102V0.673615ZM13.5956 4.19475C13.4113 4.19475 13.1751 4.2251 12.8525 4.2251V12.5057C15.4564 12.5057 17.4613 11.413 17.4613 8.25614C17.4613 5.54248 15.8194 4.20082 13.5841 4.20082L13.5956 4.19475Z" />
        <path fillRule="evenodd" clipRule="evenodd" d="M37.3603 5.14182V1.0865C36.3305 0.61301 35.2172 0.375059 34.0938 0.388356C32.0639 0.322493 30.0956 1.12816 28.6402 2.6207C27.1847 4.11323 26.3669 6.16465 26.3741 8.30473C26.3741 12.8093 29.7673 16.1118 34.0131 16.1118C35.2019 16.1973 36.3828 15.8524 37.3603 15.1344V11.073C36.4505 11.779 35.3558 12.1713 34.2263 12.1961C33.1948 12.2257 32.198 11.8027 31.4739 11.0281C30.7497 10.2535 30.3632 9.19685 30.4068 8.11047C30.3706 7.02121 30.7578 5.96358 31.4788 5.18208C32.1997 4.40058 33.192 3.96287 34.2263 3.97015C35.3567 4.01174 36.4489 4.41161 37.3603 5.11754V5.14182Z" />
        <path fillRule="evenodd" clipRule="evenodd" d="M0 0.673615V16.0328H4.00964L4.03845 10.1563H7.93863V6.60483H4.06149L4.03845 4.22506H8.23244V0.673615H0Z" />
        <path fillRule="evenodd" clipRule="evenodd" d="M21.9092 16.0328H25.9188V0.673615H21.9092V16.0328Z" />
      </g>
    </svg>
  );
}
