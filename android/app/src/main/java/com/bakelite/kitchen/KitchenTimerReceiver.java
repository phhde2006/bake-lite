package com.bakelite.kitchen;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 广播只负责唤醒。以当前登记表为准，不信任排队中的旧广播。 */
public final class KitchenTimerReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        KitchenReminders.refresh(context);
    }
}
