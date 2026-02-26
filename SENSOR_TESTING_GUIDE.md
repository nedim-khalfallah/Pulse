# VetraGuard Sensor Testing Guide

## Current Status

Both host and network sensors are designed to run as Windows services, but the service implementation isn't complete. For testing purposes, here's how to work with the sensors.

## Testing Approach

### Option 1: Run with Test Script (Recommended)

**Host Sensor:**
```powershell
cd c:\VetraGuard\host-sensor
.\run-sensor-test.ps1
```

This script will:
- Display configuration info
- Attempt to run the sensor
- Show log output
- Monitor for errors

### Option 2: Manual Console Testing

**Host Sensor:**
```powershell
# Navigate to sensor directory
cd c:\VetraGuard\host-sensor\build\bin\Release

# Ensure config exists
Copy-Item "C:\ProgramData\VetraGuard\sensor_config.json" . -Force

# Run sensor (will exit immediately but you'll see startup messages)
.\VetraGuardHostSensor.exe

# Check if any logs were created
Get-Content "C:\ProgramData\VetraGuard\sensor.log" -Tail 50
```

**Network Sensor:**
(Once built with vcpkg)
```powershell
cd c:\VetraGuard\network-sensor\build\bin\Release
Copy-Item "C:\ProgramData\VetraGuard\network_sensor_config.json" . -Force
.\VetraGuardNetworkSensor.exe
Get-Content "C:\ProgramData\VetraGuard\network_sensor.log" -Tail 50
```

## What to Expect

### Current Behavior
1. Sensor starts
2. Prints version info "VetraGuard Host Sensor v1.0.0"
3. Detects it's not running as a service
4. **Exits immediately**

### Why This Happens
The sensors are coded to run as Windows services with this flow:
1. `main()` → calls `ServiceMain()`
2. `ServiceMain()` → registers service control handler
3. If not a service → exits

## Testing Workarounds

### Check Registration
Even though sensors don't stay running, you can verify they're registered in the dashboard:

1. Open dashboard: `http://localhost:3000/sensors`
2. You should see:
   - **Host Sensor:** Serial `VG-HS-{slug}-{hostname}`, Type: `host_sensor`, Status: Offline
   - **Network Sensor:** Serial `VG-NS-{slug}-{hostname}`, Type: `network_sensor`, Status: Offline

### Test Auto-Registration
Run the sensor once - it will:
1. Read config file
2. Attempt auto-registration if `sensor_id` is empty
3. Update config with received `sensor_id`
4. Exit

Check the config after running:
```powershell
Get-Content "c:\VetraGuard\host-sensor\build\bin\Release\sensor_config.json" | ConvertFrom-Json | Select-Object sensor_id
```

If `sensor_id` field is populated (e.g., `"673bfa..."` instead of empty), auto-registration worked! ✅

### Monitor MQTT (If Sensor Stays Running)
If you modify the sensor to stay running:

```powershell
# In one terminal - monitor MQTT
docker exec -it mosquitto mosquitto_sub -h localhost -t "vetraguard/#" -v

# In another terminal - run sensor
.\run-sensor-test.ps1
```

## Making Sensors Run Continuously

### Quick Fix (For Testing)
To make sensors run continuously, you would need to modify the C++ code:

**In `main.cpp`:**
```cpp
// Current code (exits immediately):
int main() {
    if (!running_as_service) {
        return 1;  // ← This exits
    }
}

// Modified for testing:
int main() {
    if (!running_as_service) {
        std::cout << "Running in standalone mode..." << std::endl;
        // Initialize collectors
        // Start MQTT connection
        // Enter main loop
        while (true) {
            // Collect & send telemetry
            std::this_thread::sleep_for(std::chrono::seconds(30));
        }
    }
}
```

### Proper Solution (For Production)
Implement full Windows service support with proper:
- `ServiceMain()` function
- Service control handler
- Service status reporting
- Graceful shutdown handling

## Verification Checklist

Use this to verify what's working:

- [ ] Wizard completes successfully
- [ ] Config files created in `C:\ProgramData\VetraGuard\`
- [ ] Sensor registered in dashboard (appears in sensors list)
- [ ] Sensor executable runs without crashing
- [ ] Auto-registration updates config with `sensor_id`
- [ ] **NOT YET:** Sensor sends telemetry to MQTT
- [ ] **NOT YET:** Sensor shows as "Online" in dashboard

## Recommended Testing Flow

1. **Run Setup Wizard**
   ```powershell
   cd c:\VetraGuard\sensor-setup-wizard\publish
   Start-Process -FilePath ".\VetraGuard.SensorSetup.UI.exe" -Verb RunAs
   ```
   - Select sensor type (Host or Network)
   - Enter credentials
   - Complete installation

2. **Verify Registration**
   - Open dashboard
   - Check sensors list
   - Confirm sensor appears with correct type

3. **Test Sensor Executable**
   ```powershell
   cd c:\VetraGuard\host-sensor
   .\run-sensor-test.ps1
   ```

4. **Check Auto-Registration**
   ```powershell
   Get-Content "C:\ProgramData\VetraGuard\sensor_config.json" | ConvertFrom-Json
   # Look for populated sensor_id field
   ```

## Next Steps for Full Testing

To get sensors fully operational:

1. **For Host Sensor:**
   - Modify `main.cpp` to support standalone mode
   - Rebuild: `cmake --build build --config Release`
   - Test with `run-sensor-test.ps1`

2. **For Network Sensor:**
   - Install vcpkg (see `build_guide.md`)
   - Install dependencies
   - Build sensor
   - Test similar to host sensor

3. **Verify Telemetry Flow:**
   - Ensure MQTT broker running
   - Monitor MQTT topics
   - Confirm data appears in dashboard

## Troubleshooting

### Sensor Won't Run
- Check config file exists in sensor directory
- Verify all DLL dependencies are present
- Run from the correct directory (build\bin\Release)

### No Logs Created
- Check write permissions on `C:\ProgramData\VetraGuard\`
- Verify `log_file_path` in config is correct

### Registration Fails
- Ensure backend is running on configured URL
- Check API key is valid
- Verify network connectivity

## Summary

**What Works Now:**
- ✅ Wizard creates configs correctly
- ✅ Sensors register in dashboard
- ✅ Auto-registration functionality

**What Needs Work:**
- ❌ Sensors exit immediately (not coded for standalone mode)
- ❌ No telemetry being sent (sensors don't stay running)
- ❌ Dashboard shows "Offline" (sensors aren't running)

**For Full Testing:** Modify sensor code to support standalone/console mode, then rebuild and test telemetry flow.
