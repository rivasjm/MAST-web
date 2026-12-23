-----------------------------------------------------------------------
--  MAST-web: stub to compile MAST to wasm32-wasip1 with GNAT-LLVM.
--
--  The original body uses "select ... then abort" (restricted in WASI).
--  This stub replaces ONLY the body during the build in
--  build/mast-src/; the third_party/mast submodule is not modified.
--
--  The HOSPA parameter assignment tool is not exposed in the web
--  interface. If invoked, it fails explicitly.
-----------------------------------------------------------------------
package body Mast.Linear_Scheduling_Parameters_Assignment_Tools is

   procedure HOSPA
     (The_System : in out Mast.Systems.System;
      The_Tool   : Mast.Tools.Worst_Case_Analysis_Tool;
      Verbose    : in Boolean := True)
   is
      pragma Unreferenced (The_System, The_Tool, Verbose);
   begin
      raise Program_Error with
        "HOSPA is not available in the WebAssembly build";
   end HOSPA;

end Mast.Linear_Scheduling_Parameters_Assignment_Tools;
