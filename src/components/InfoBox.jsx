// components/InfoBox.jsx
"use client";

import React from "react";
import { useRouter } from "next/navigation";

const InfoBox = ({
  title,
  titleLine2,
  number,
  url,
  bgColor,
  compact = false,
  featured = false,
}) => {
  const router = useRouter();

  const handleClick = () => {
    if (url.startsWith("http")) {
      window.open(url, "_blank"); // external link
    } else {
      router.push(url); // internal link
    }
  };

  const shellClass = featured
    ? "rounded-2xl px-6 py-8 sm:px-8 sm:py-10 shadow-lg hover:shadow-xl hover:scale-[1.02] min-h-[168px]"
    : compact
      ? "rounded-lg p-3 shadow-md hover:scale-[1.02]"
      : "rounded-xl p-4 sm:p-5 shadow-lg hover:scale-105";

  const numberClass = featured
    ? "text-4xl sm:text-5xl font-extrabold tabular-nums tracking-tight"
    : compact
      ? "text-xl font-bold leading-none"
      : "text-2xl sm:text-3xl font-extrabold";

  const titleClass = featured
    ? "mt-4 text-center text-sm sm:text-base font-semibold leading-snug text-white/95 max-w-[18rem] text-balance"
    : compact
      ? "mt-1 text-xs text-center leading-tight"
      : "mt-1 sm:mt-2 text-sm sm:text-lg text-center";

  return (
    <div
      onClick={handleClick}
      className={`cursor-pointer transition-transform transform flex flex-col justify-center items-center text-white w-full ${shellClass}`}
      style={{ backgroundColor: bgColor || "#4f46e5" }}
    >
      <p className={numberClass}>{number}</p>
      <p className={titleClass}>{title}</p>
      {titleLine2 ? (
        <p className="mt-1 text-center text-sm sm:text-base font-medium leading-snug text-white/90 max-w-[18rem] text-balance">
          {titleLine2}
        </p>
      ) : null}
    </div>
  );
};

export default InfoBox;
