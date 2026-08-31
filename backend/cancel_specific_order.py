from app import create_app
from app.extensions import db
from app.models import Order, Product
from app.services.shiprocket_service import ShiprocketService

def cancel_order_by_number(order_number):
    app = create_app()
    with app.app_context():
        order = Order.query.filter_by(order_number=order_number).first()
        if not order:
            print(f"Order {order_number} not found.")
            return

        if order.order_status in ["cancelled", "shipped", "delivered"]:
            print(f"Order is already {order.order_status}. Cannot cancel.")
            return

        print(f"Canceling order {order.order_number} (ID: {order.id})...")
        
        # Restore stock
        for item in order.order_items:
            if item.product_id:
                product = db.session.get(Product, item.product_id)
                if product:
                    product.stock_quantity += item.quantity
                    print(f"Restored {item.quantity} stock for product {product.name}")

        order.order_status = "cancelled"

        active_shipment = next((s for s in order.shipments if s.status != "cancelled"), None) if hasattr(order, "shipments") and order.shipments else None
        if active_shipment:
            active_shipment.status = "cancelled"
            if active_shipment.shiprocket_order_id:
                try:
                    res = ShiprocketService.cancel_order([active_shipment.shiprocket_order_id])
                    print(f"Shiprocket cancelled: {res}")
                except Exception as e_sr:
                    print(f"Shiprocket cancel warning: {str(e_sr)}")

        db.session.commit()
        print(f"Order {order_number} successfully cancelled.")

if __name__ == "__main__":
    cancel_order_by_number("ORD-20260831-7A57A4")
