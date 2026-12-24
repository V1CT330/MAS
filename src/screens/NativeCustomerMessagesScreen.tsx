import React from "react";
import NativeDeveloperInboxScreen from "./NativeDeveloperInboxScreen";

export default function NativeCustomerMessagesScreen({ onBack }: { onBack: () => void }) {
  return <NativeDeveloperInboxScreen onBack={onBack} audience="customer" />;
}
