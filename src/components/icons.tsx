import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { className?: string };

function make(d: string, strokeWidth = 2) {
  function Icon({ className = "size-4", ...rest }: IconProps) {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        {...rest}
      >
        <path d={d} />
      </svg>
    );
  }
  return Icon;
}

export const Coin = make("M15 8.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.6-.6-3-1.6M12 5v14", 2.4);
export const Refresh = make("M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5", 1.8);
export const Users = make("M9 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6", 1.8);
export const Bell = make("M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0", 1.8);
export const Search = make("M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14zM21 21l-4.3-4.3", 2.2);
export const ChevronDown = make("M6 9l6 6 6-6");
export const Plus = make("M12 5v14M5 12h14", 2.6);
export const Download = make("M12 4v12M7 11l5 5 5-5M4 20h16", 2.2);
export const Trend = make("M3 17l6-6 4 4 8-8M15 7h6v6");
export const Check = make("M20 6L9 17l-5-5", 2.2);
export const Eye = make("M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6z");
export const Close = make("M18 6L6 18M6 6l12 12");
export const Sun = make("M12 4V2M12 22v-2M4.9 4.9 3.5 3.5M20.5 20.5l-1.4-1.4M4 12H2M22 12h-2M4.9 19.1l-1.4 1.4M20.5 3.5l-1.4 1.4M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10z", 1.8);
export const Moon = make("M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z", 1.8);
export const Gear = make("M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M16 4a2 2 0 1 0 0 4 2 2 0 1 0 0-4zM10 10a2 2 0 1 0 0 4 2 2 0 1 0 0-4zM18 16a2 2 0 1 0 0 4 2 2 0 1 0 0-4z", 1.8);
export const ArrowUpRight = make("M7 17L17 7M9 7h8v8", 2.2);
export const Upload = make("M12 16V4M7 9l5-5 5 5M4 20h16", 2.2);
