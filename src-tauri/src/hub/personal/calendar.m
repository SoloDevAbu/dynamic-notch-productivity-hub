#import <EventKit/EventKit.h>
#import <Foundation/Foundation.h>

// Access is opt-in. EventKit has no read-only permission on macOS 14,
// so this bridge deliberately exposes no mutation or reminders methods.
static EKEventStore *store;
static id observer;
static BOOL pending;

void dn_close(void) {
    @autoreleasepool {
        @synchronized ([EKEventStore class]) {
            if (observer) [[NSNotificationCenter defaultCenter] removeObserver:observer];
            observer = nil;
            store = nil;
        }
    }
}

static BOOL allowed(void) {
    EKAuthorizationStatus state = [EKEventStore authorizationStatusForEntityType:EKEntityTypeEvent];
    // EventKit keeps the old Authorized value as an alias of FullAccess.
    // Write-only access must never enable reads.
    return state == EKAuthorizationStatusFullAccess;
}

static char *encode(NSArray *values) {
    NSData *data = [NSJSONSerialization dataWithJSONObject:values options:0 error:nil];
    if (!data || data.length > 1024 * 1024) return NULL;
    return strdup([[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding].UTF8String);
}

char *dn_calendar(const char *raw, void (*changed)(void)) {
    @autoreleasepool {
        NSDictionary *input = [NSJSONSerialization JSONObjectWithData:
            [NSData dataWithBytes:raw length:strlen(raw)] options:0 error:nil];
        EKEventStore *source;
        @synchronized ([EKEventStore class]) {
            if (!store) store = [[EKEventStore alloc] init];
            source = store;
        }
        if (!allowed() && [input[@"ask"] boolValue]) {
            dispatch_semaphore_t gate = dispatch_semaphore_create(0);
            void (^reply)(BOOL, NSError *) = ^(BOOL granted, NSError *error) {
                dispatch_semaphore_signal(gate);
            };
            // Test the API itself. Rust links with -nodefaultlibs and Clang's
            // OS version check can otherwise need an unavailable runtime shim.
            if ([source respondsToSelector:@selector(requestFullAccessToEventsWithCompletion:)]) {
                [source requestFullAccessToEventsWithCompletion:reply];
            } else {
                [source requestAccessToEntityType:EKEntityTypeEvent completion:reply];
            }
            dispatch_semaphore_wait(gate, dispatch_time(DISPATCH_TIME_NOW, 60 * NSEC_PER_SEC));
        }
        if (!allowed()) { dn_close(); return NULL; }
        @synchronized ([EKEventStore class]) {
            if (source != store) return NULL;
            if (!observer) observer = [[NSNotificationCenter defaultCenter]
                addObserverForName:EKEventStoreChangedNotification object:source queue:NSOperationQueue.mainQueue
                usingBlock:^(NSNotification *note) {
                    if (pending) return;
                    pending = YES;
                    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 300 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
                        pending = NO;
                        @synchronized ([EKEventStore class]) { if (observer) changed(); }
                    });
                }];
            NSMutableArray *rows = [NSMutableArray array], *selected = [NSMutableArray array];
            for (EKCalendar *cal in [source calendarsForEntityType:EKEntityTypeEvent]) {
                if ([input[@"calendars"] containsObject:cal.calendarIdentifier]) [selected addObject:cal];
                if (!input[@"from"]) [rows addObject:@{@"id":cal.calendarIdentifier,@"title":cal.title ?: @""}];
            }
            if (!selected.count) return encode(rows);
            NSDate *from = [NSDate dateWithTimeIntervalSince1970:[input[@"from"] doubleValue]/1000];
            NSDate *to = [NSDate dateWithTimeIntervalSince1970:[input[@"to"] doubleValue]/1000];
            NSPredicate *filter = [source predicateForEventsWithStartDate:from endDate:to calendars:selected];
            [source enumerateEventsMatchingPredicate:filter usingBlock:^(EKEvent *event, BOOL *stop) {
                NSString *title = event.title ?: @"Event";
                if ([input[@"q"] length] && ![title localizedCaseInsensitiveContainsString:input[@"q"]]) return;
                NSNumber *start = @(llround(event.startDate.timeIntervalSince1970 * 1000));
                [rows addObject:@{@"external":@YES,@"event":@YES,@"at":start,@"start":start,
                    @"id": event.eventIdentifier ?: NSUUID.UUID.UUIDString,@"title":title,
                    @"all":@(event.isAllDay),@"location":event.location ?: @"",
                    @"minutes":@([event.endDate timeIntervalSinceDate:event.startDate]/60),
                    @"body":event.notes ?: @"",@"url":event.URL.absoluteString ?: @"",@"color":@"#86d9fe"}];
                if (rows.count >= 80) *stop = YES;
            }];
            return encode(rows);
        }
    }
}
