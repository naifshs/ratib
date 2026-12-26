// Prints how this Mac's Shortcuts stores a Message automation. Trial only.
#import <Foundation/Foundation.h>
#import <objc/runtime.h>
#import <dlfcn.h>
static void dump(Class c) {
  if (!c) return;
  printf("CLASS %s : %s\n", class_getName(c), class_getSuperclass(c) ? class_getName(class_getSuperclass(c)) : "");
  for (int meta = 1; meta >= 0; meta--) {
    unsigned n = 0; Method *m = class_copyMethodList(meta ? object_getClass(c) : c, &n);
    for (unsigned i = 0; i < n; i++) printf("  %s%s %s\n", meta ? "+" : "-", sel_getName(method_getName(m[i])), method_getTypeEncoding(m[i]) ?: "");
  }
}
int main(void) { @autoreleasepool {
  for (NSString *f in @[@"WorkflowKit", @"ContentKit", @"ToolKit", @"WorkflowUI"])
    printf("%s %s\n", f.UTF8String, dlopen([NSString stringWithFormat:@"/System/Library/PrivateFrameworks/%@.framework/%@", f, f].UTF8String, RTLD_NOW) ? "ok" : "missing");
  dump(NSClassFromString(@"WFMessageTrigger")); dump(NSClassFromString(@"WFTrigger"));
  unsigned n = 0; Class *all = objc_copyClassList(&n);
  for (unsigned i = 0; i < n; i++) { const char *s = class_getName(all[i]);
    if (strstr(s, "MessageTrigger") || strstr(s, "MessageCondition") || strstr(s, "SerializedTrigger") || strstr(s, "UnifiedTrigger") || strstr(s, "WorkflowTrigger")) printf("FOUND %s\n", s); }
} return 0; }
