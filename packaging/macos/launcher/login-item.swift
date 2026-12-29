// Start at Login: the app as one of macOS's login items. macOS keeps the
// switch (System Settings > General > Login Items lists it too), so the π
// menu asks for it each time and nothing is stored here.

import AppKit
import ServiceManagement

enum LoginItem {
    static var enabled: Bool { SMAppService.mainApp.status == .enabled }

    static func enable() throws {
        do { try SMAppService.mainApp.register() } catch {
            // Turned off in System Settings, it can only be turned on there.
            guard SMAppService.mainApp.status == .requiresApproval else { throw error }
        }
        if SMAppService.mainApp.status == .requiresApproval { SMAppService.openSystemSettingsLoginItems() }
    }

    static func disable() throws { try SMAppService.mainApp.unregister() }

    /// Whether macOS opened the app at login, not the user. Holds only while
    /// applicationDidFinishLaunching runs.
    static var openedApp: Bool {
        guard let event = NSAppleEventManager.shared().currentAppleEvent, event.eventID == kAEOpenApplication else { return false }
        return event.paramDescriptor(forKeyword: keyAEPropData)?.enumCodeValue == keyAELaunchedAsLogInItem
    }

    // MARK: Updates

    /// Set for the new app when an update replaces one that starts at login.
    /// The app is ad-hoc signed: every version has another identity, which
    /// macOS may not take for the one it registered.
    /// A private hand-off, not a user preference: never adopt another app's login item.
    private static let keepVariable = "PI_WB_KEEP_LOGIN_ITEM"

    static func passOn(to environment: inout [String: String]) {
        environment[keepVariable] = Bundle.main.bundleIdentifier
    }

    static func restoreAfterUpdate() {
        let requested = ProcessInfo.processInfo.environment[keepVariable]
        unsetenv(keepVariable)
        guard let id = Bundle.main.bundleIdentifier, requested == id else { return }
        try? SMAppService.mainApp.register()
    }
}
