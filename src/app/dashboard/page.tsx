import { auth, currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { UserButton } from "@clerk/nextjs";
import { prisma } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";

function ClientUpgradeButton() {
  return (
    <form action="/api/stripe" method="GET">
      <Button type="submit">Upgrade via Stripe</Button>
    </form>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: { session_id?: string } }) {
  const userAuth = await auth();
  const clUser = await currentUser();

  if (!userAuth.userId || !clUser) {
    redirect("/");
  }

  const user = await prisma.user.findUnique({
    where: { id: userAuth.userId }
  });

  let isSubscribed = user?.isSubscribed ?? false;

  // Process manual local test checkout session if webhook is not hitting localhost
  const { session_id } = await searchParams;
  if (session_id && !isSubscribed) {
    try {
      const session = await stripe.checkout.sessions.retrieve(session_id);
      if (session.payment_status === "paid" || session.status === "complete") {
        
        // Retrieve subscription to get customer ID since it's a subscription mode checkout
        const subscription = await stripe.subscriptions.retrieve(session.subscription as string);

        await prisma.user.upsert({
          where: { id: userAuth.userId },
          update: { 
            isSubscribed: true,
            stripeCustomerId: subscription.customer as string 
          },
          create: {
            id: userAuth.userId,
            email: clUser.emailAddresses[0]?.emailAddress || "user@example.com",
            isSubscribed: true,
            stripeCustomerId: subscription.customer as string
          }
        });
        isSubscribed = true;
      }
    } catch(err) {
      console.error("Local session retrieve error:", err);
    }
  }
  
  const records = await prisma.record.findMany({
    where: { userId: userAuth.userId },
    orderBy: { createdAt: 'desc' }
  });

  return (
    <div className="flex flex-col min-h-[100dvh] w-full p-8 space-y-8 bg-gray-50">
      <header className="flex justify-between items-center bg-white shadow-sm p-4 rounded-xl border">
        <h1 className="text-xl font-bold">Dashboard</h1>
        <div className="flex gap-4 items-center">
            <span>Welcome, {clUser.firstName || clUser.emailAddresses[0]?.emailAddress}</span>
            {!isSubscribed && <ClientUpgradeButton />}
            <Link href="/">
               <Button variant="outline">Back to Recorder</Button>
            </Link>
            <UserButton afterSignOutUrl="/" />
        </div>
      </header>
      <div className="flex-1 bg-white p-6 rounded-xl shadow-sm border space-y-4">
        <h2 className="text-lg font-bold">Your Saved Transcriptions</h2>
        {!isSubscribed && (
          <div className="p-4 bg-yellow-100 text-yellow-800 rounded">
            You are not subscribed. Please purchase a subscription to save more records and use AI.
          </div>
        )}
        <div className="space-y-4 pt-4">
          {records.length === 0 ? (
             <p className="text-gray-500">No records found.</p>
          ) : records.map(record => (
             <div key={record.id} className="p-4 border rounded shadow-sm flex flex-col gap-2 bg-gray-50">
               <span className="text-xs text-gray-500">{record.createdAt.toLocaleString()}</span>
               <p>{record.text}</p>
               {record.response && (
                 <div className="bg-slate-800 text-white rounded p-3 mt-2">
                   <span className="text-xs font-semibold block mb-1">ChatGPT Response:</span>
                   <p>{record.response}</p>
                 </div>
               )}
             </div>
          ))}
        </div>
      </div>
    </div>
  );
}
