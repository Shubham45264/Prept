"use client"

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Coins } from "lucide-react";
import UpgradeModal from "@/components/UpgradeModal"

export default function CreditButton({ role, credits }) {
  const [open, setOpen] = useState(false);

  const handleClick = () => {
    if (role === "INTERVIEWER") {
      window.location.href = "/dashboard";

    } else {
      setOpen(true);
    }

  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="border-amber-400/25 bg-amber-400/10 text-amber-400 hover:bg-amber-400/15 hover:text-amber-300 cursor-pointer"
        onClick={handleClick}
      >
        <Coins size={14} />
        <span>
          {credits} {role === "INTERVIEWER" ? "Earned" : "Credits"}
        </span>
      </Button>

      <UpgradeModal open={open} onOpenChange={setOpen}/>
    </>
  );
}