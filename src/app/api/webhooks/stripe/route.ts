import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { stripe } from "@/lib/stripe";
import { prisma } from "@/lib/prisma";
import Stripe from "stripe";

export async function POST(req: NextRequest) {
  const body = await req.text();
  const signature = (await headers()).get("Stripe-Signature") as string;

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!
    );
  } catch (error: any) {
    return new NextResponse(`Webhook Error: ${error.message}`, { status: 400 });
  }

  const session = event.data.object as Stripe.Checkout.Session;

  if (event.type === "checkout.session.completed") {
    const subscription = await stripe.subscriptions.retrieve(
      session.subscription as string
    );

    if (!session?.metadata?.userId) {
      return new NextResponse("User id is required", { status: 400 });
    }

    await prisma.user.upsert({
      where: {
        id: session.metadata.userId,
      },
      update: {
        stripeCustomerId: subscription.customer as string,
        isSubscribed: true,
      },
      create: {
        id: session.metadata.userId,
        email: session.customer_email || "test@test.com",
        stripeCustomerId: subscription.customer as string,
        isSubscribed: true,
      },
    });
  }

  if (event.type === "invoice.payment_succeeded") {
    const subscription = await stripe.subscriptions.retrieve(
      session.subscription as string
    );

    await prisma.user.update({
      where: {
        stripeCustomerId: subscription.customer as string,
      },
      data: {
        isSubscribed: true,
      },
    });
  }

  return new NextResponse(null, { status: 200 });
}

