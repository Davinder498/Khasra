package com.khasra.mobile.uitest;

import android.content.Context;
import android.content.Intent;
import android.os.SystemClock;
import android.util.Log;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.Direction;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.UiObject2;
import androidx.test.uiautomator.Until;
import java.io.File;
import org.junit.Assert;
import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * Runs on the installed Android phone. UiAutomator 2.3.0 injects genuine
 * two-pointer gestures via Android InputManager, not ADB single-touch swipes.
 * Zoom/camera assertions are performed on the paired ReactNativeJS log trace.
 */
@RunWith(AndroidJUnit4.class)
public class KhasraZoomTest {
    private static final String TAG = "KhasraZoomUITest";
    private static final String MAP_TARGET = "Khasra zoom test target";
    private final UiDevice device = UiDevice.getInstance(
        InstrumentationRegistry.getInstrumentation());

    private void step(String label) {
        Log.i(TAG, label);
    }

    private UiObject2 required(androidx.test.uiautomator.BySelector selector,
                               long timeoutMillis, String message) {
        UiObject2 found = device.wait(Until.findObject(selector), timeoutMillis);
        Assert.assertNotNull(message, found);
        return found;
    }

    private UiObject2 villageMapAction() {
        long deadline = SystemClock.elapsedRealtime() + 45000;
        while (SystemClock.elapsedRealtime() < deadline) {
            // The emulator's launcher can show an ANR over the already-open app.
            // Dismiss only this known system dialog and still require Khasra's home.
            UiObject2 launcherAlert = device.findObject(
                By.text("Pixel Launcher isn't responding").pkg("android"));
            if (launcherAlert != null) {
                required(By.text("Wait").pkg("android"), 1500,
                    "Pixel Launcher dialog could not be dismissed").click();
            }
            UiObject2 action = device.wait(Until.findObject(By.text("View village map")), 1000);
            if (action != null) return action;
        }
        throw new AssertionError("Khasra home did not open");
    }

    private File evidenceDirectory() {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File external = context.getExternalFilesDir(null);
        Assert.assertNotNull("App external-files directory was unavailable", external);
        File folder = new File(external, "khasra-zoom-evidence");
        Assert.assertTrue("Could not create evidence directory", folder.isDirectory() || folder.mkdirs());
        return folder;
    }

    private void screenshot(String name) {
        File path = new File(evidenceDirectory(), name + ".png");
        Assert.assertTrue("Android failed to capture " + name, device.takeScreenshot(path));
        step("SCREENSHOT " + name);
    }

    private UiObject2 gestureTarget() {
        UiObject2 target = device.wait(Until.findObject(By.desc(MAP_TARGET)), 12000);
        Assert.assertNotNull("Missing test-only map target; build a release APK with "
            + "EXPO_PUBLIC_KHASRA_ZOOM_TRACE=1. Do not run a normal APK.", target);
        return target;
    }

    private void pinch(String name, boolean zoomIn) {
        step("BEFORE " + name);
        UiObject2 target = gestureTarget();
        // The map has a top toolbar and a bottom parcel panel. UIAutomator's
        // default pinchClose starts at the outer corners of the target, where
        // those Android overlays can steal one finger. The pinchOpen starts
        // centrally, which explains the previous test's one-sided pass.
        // Restrict both gestures to the clear, central map canvas.
        target.setGestureMarginsPercentage(0.18f, 0.27f, 0.18f, 0.27f);
        step("GESTURE_AREA " + name + " " + target.getVisibleBounds());
        if (zoomIn) {
            target.pinchOpen(0.65f, 850);
        } else {
            target.pinchClose(0.65f, 850);
        }
        SystemClock.sleep(1400);
        step("AFTER " + name);
        screenshot(name + "-immediate");
        // Observe camera movement caused by asynchronous Bhunaksha image arrival.
        SystemClock.sleep(8000);
        step("SETTLED " + name);
        screenshot(name + "-settled");
    }

    @Test
    public void uggiOneRealPinchZoomAndPan() {
        try {
            Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
            Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
            Assert.assertNotNull("Khasra launch intent unavailable", launch);
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
            context.startActivity(launch);
            villageMapAction().click();
            required(By.text("Search village"), 25000, "Village search tab unavailable").click();

            UiObject2 input = device.wait(Until.findObject(
                By.descContains("Search Bhunaksha village")), 16000);
            if (input == null) {
                input = required(By.clazz("android.widget.EditText"), 12000,
                    "Village search input unavailable");
            }
            input.click();
            input.setText("Uggi");

            UiObject2 village = device.wait(Until.findObject(By.descContains("Uggi-1")), 50000);
            if (village == null) {
                village = required(By.textContains("Uggi-1"), 18000,
                    "Uggi-1 village not returned by live directory");
            }
            village.click();
            required(By.text("Fit map"), 100000,
                "Uggi-1 live map did not render; check the Bhunaksha API").click();

            required(By.desc("Karam labels").checked(true), 45000,
                "Uggi-1 Karam labels did not default to on").click();
            required(By.desc("Karam labels").checked(false), 12000,
                "Karam labels could not be turned off");

            SystemClock.sleep(2200);
            gestureTarget();
            screenshot("00-overview");
            step("BASELINE");

            pinch("in01", true);
            pinch("in02", true);
            pinch("out01", false);
            pinch("out02", false);
            pinch("in03", true);
            pinch("out03", false);

            step("BEFORE pan01");
            gestureTarget().swipe(Direction.LEFT, 0.35f, 850);
            SystemClock.sleep(1400);
            step("AFTER pan01");
            screenshot("pan-immediate");
            SystemClock.sleep(8000);
            step("SETTLED pan01");
            screenshot("pan-settled");

            required(By.text("Fit map"), 20000, "Fit map disappeared").click();
            SystemClock.sleep(2000);
            screenshot("fit-map");

            required(By.desc("Karam labels").checked(false), 12000,
                "Karam toggle disappeared").click();
            required(By.desc("Karam labels").checked(true), 12000,
                "Karam labels could not be turned back on");
            SystemClock.sleep(4000);
            screenshot("karam-visible");
            pinch("karam-in01", true);
            pinch("karam-out01", false);
            step("COMPLETE");
        } catch (Throwable problem) {
            try {
                screenshot("failure");
                step("ERROR " + problem.getClass().getSimpleName() + ": " + problem.getMessage());
            } catch (Exception ignored) {
                Log.e(TAG, "Could not capture failure screenshot", ignored);
            }
            throw problem;
        }
    }
}
