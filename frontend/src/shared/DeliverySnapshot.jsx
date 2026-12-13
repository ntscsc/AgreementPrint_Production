import React from "react";
import "../commerce/delivery.css";
export default function DeliverySnapshot({ order }) {
  return (
    <p className="fulfillment-address">
      {[
        order.recipientName,
        order.recipientMobile,
        order.deliveryAddress,
        order.deliveryCity,
        order.deliveryState,
        order.deliveryPincode,
      ]
        .filter(Boolean)
        .join("\n")}
    </p>
  );
}
