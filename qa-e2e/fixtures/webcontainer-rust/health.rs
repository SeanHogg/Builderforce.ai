// Rebuild with rustc --target wasm32-wasip1 --crate-type cdylib -C opt-level=z
// -C panic=abort -C strip=symbols health.rs -o health.wasm
#[link(wasm_import_module = "bfwc")]
extern "C" {
    fn listen(port: u32) -> i32;
    fn respond(id: u32, status: u32, head: *const u8, head_len: usize, body: *const u8, body_len: usize);
}

#[no_mangle]
pub extern "C" fn bfwc_abi_version() -> u32 { 1 }

#[no_mangle]
pub extern "C" fn bfwc_start() -> i32 { unsafe { listen(8000) } }

#[no_mangle]
pub extern "C" fn bfwc_poll() -> u32 { 0 }

#[no_mangle]
pub extern "C" fn bfwc_alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}

// Both input buffers are allocations transferred back by the host.
#[no_mangle]
pub unsafe extern "C" fn bfwc_request(id: u32, head: *mut u8, head_len: usize, body: *mut u8, body_len: usize) {
    let head = Box::from_raw(std::ptr::slice_from_raw_parts_mut(head, head_len));
    let _body = Box::from_raw(std::ptr::slice_from_raw_parts_mut(body, body_len));
    let path = head.split(|b| *b == b' ').nth(1).unwrap_or_default();
    let ok = path.split(|b| *b == b'\n').next().unwrap_or_default().ends_with(b"/health");
    let headers = b"content-type:application/json";
    let payload: &[u8] = if ok { br#"{"runtime":"rust","status":"ok"}"# } else { b"{}" };
    respond(id, if ok { 200 } else { 404 }, headers.as_ptr(), headers.len(), payload.as_ptr(), payload.len());
}
